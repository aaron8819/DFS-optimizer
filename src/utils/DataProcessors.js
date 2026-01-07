import { DataUtils } from './DataUtils';

export const DataProcessors = {
  VegasDataFetcher: {
    parseFromPaste: (pastedText) => {
      const lines = pastedText.split('\n').filter(line => line.trim());
      const vegasMap = {};
      
      lines.forEach(line => {
        const parts = line.split('\t');
        if (parts.length >= 5) {
          const team = parts[1]?.trim();
          const impliedTotal = parseFloat(parts[2]) || 0;
          const spread = parseFloat(parts[3]) || 0;
          const overUnder = parseFloat(parts[4]) || 0;
          
          if (team) {
            const normalizedTeam = DataUtils.normalizeTeamName(team);
            vegasMap[normalizedTeam] = {
              team_total: impliedTotal,
              spread: spread,
              game_total: overUnder
            };
          }
        }
      });
      
      return vegasMap;
    }
  },

  DefenseRankingsProcessor: {
    parseDefenseRankings: (data) => {
      const rankingsMap = {};
      
      data.forEach(row => {
        const teamName = row.Team || row.TEAM || '';
        if (!teamName) return;
        
        const normalizedTeam = DataUtils.normalizeTeamName(teamName);
        const keys = Object.keys(row);
        const rankKeys = keys.filter(k => k.toUpperCase().startsWith('RANK'));
        
        let qbRank = 50, rbRank = 50, wrRank = 50, teRank = 50, dstRank = 50;
        
        if (rankKeys.length >= 4) {
          qbRank = parseInt(row[rankKeys[0]]) || 50;
          rbRank = parseInt(row[rankKeys[1]]) || 50;
          wrRank = parseInt(row[rankKeys[2]]) || 50;
          teRank = parseInt(row[rankKeys[3]]) || 50;
        }
        
        if (rankKeys.length >= 6) {
          dstRank = parseInt(row[rankKeys[5]]) || 50;
        }
        
        rankingsMap[normalizedTeam] = {
          QB: qbRank, RB: rbRank, WR: wrRank, TE: teRank,
          DST: dstRank, DEF: dstRank, 'D/ST': dstRank
        };
      });
      
      return rankingsMap;
    }
  },

  RecentGamesProcessor: {
    parseRecentGames: (data, position) => {
      console.log(`Parsing recent games for ${position}: ${data.length} rows`);
      const recentMap = {};
      
      data.forEach(row => {
        const playerName = row.Player || row['Player Name'] || row.Name || '';
        if (!playerName) return;
        
        const normalizedName = DataUtils.normalizePlayerName(playerName);
        const fptsPerGame = parseFloat(row['FPTS/G'] || row['Fpts/G'] || row['FPPG'] || row['PPG'] || row['Pts/G'] || 0);
        const totalFpts = parseFloat(row.FPTS || row.Fpts || row['Fantasy Points'] || row.Points || row.PTS || 0);
        const games = parseInt(row.G || row.GP || row.Games || row['Games Played'] || 0);
        
        let avg = fptsPerGame;
        if (!avg && totalFpts && games) {
          avg = games > 0 ? totalFpts / games : 0;
        }
        
        if (avg === 0) return;
        
        const floor = avg * 0.6;
        const stdevMultiplier = { 'QB': 0.25, 'RB': 0.30, 'WR': 0.35, 'TE': 0.35 }[position] || 0.30;
        const stdev = avg * stdevMultiplier;
        
        recentMap[normalizedName] = {
          avg: parseFloat(avg.toFixed(2)),
          floor: parseFloat(floor.toFixed(2)),
          stdev: parseFloat(stdev.toFixed(2))
        };
      });
      
      console.log(`${position}: Parsed ${Object.keys(recentMap).length} players`);
      return recentMap;
    }
  },

  /**
   * Weekly Data Processor - Parses a single file with all players' weekly fantasy points
   * Extracts the last 4 actual games (excluding BYEs) and calculates stats
   * 
   * NEW: Also calculates trend direction, strength, and streak information
   */
  WeeklyDataProcessor: {
    /**
     * Calculate trend direction and strength from an array of scores
     * Uses simple linear regression to determine if player is trending up/down
     * @param {Array} scores - Array of fantasy scores in chronological order
     * @returns {Object} { direction: 'up'|'down'|'flat', strength: number, slope: number }
     */
    _calculateTrend: (scores) => {
      if (!scores || scores.length < 2) {
        return { direction: 'flat', strength: 0, slope: 0 };
      }
      
      const n = scores.length;
      // Simple linear regression: y = mx + b
      // x = week index (0, 1, 2, 3...)
      // y = score
      
      // Calculate means
      const xMean = (n - 1) / 2; // Mean of 0, 1, 2, ... n-1
      const yMean = scores.reduce((a, b) => a + b, 0) / n;
      
      // Calculate slope (m)
      let numerator = 0;
      let denominator = 0;
      for (let i = 0; i < n; i++) {
        numerator += (i - xMean) * (scores[i] - yMean);
        denominator += Math.pow(i - xMean, 2);
      }
      
      const slope = denominator !== 0 ? numerator / denominator : 0;
      
      // Normalize slope as percentage of average score per week
      const normalizedSlope = yMean > 0 ? slope / yMean : 0;
      
      // Determine direction with threshold
      // Slope must represent at least 5% change per week to be considered trending
      let direction = 'flat';
      if (normalizedSlope > 0.05) {
        direction = 'up';
      } else if (normalizedSlope < -0.05) {
        direction = 'down';
      }
      
      // Strength is the absolute normalized slope (0-1 scale, capped)
      const strength = Math.min(1, Math.abs(normalizedSlope) * 2);
      
      return {
        direction,
        strength: parseFloat(strength.toFixed(3)),
        slope: parseFloat(slope.toFixed(2))
      };
    },
    
    /**
     * Identify streaks (consecutive games above or below average)
     * @param {Array} scores - Array of fantasy scores in chronological order
     * @param {number} avg - Average score
     * @returns {Object} { type: 'hot'|'cold'|null, count: number, consecutive: boolean }
     */
    _calculateStreak: (scores, avg) => {
      if (!scores || scores.length < 2 || avg <= 0) {
        return { type: null, count: 0, consecutive: false };
      }
      
      // Count consecutive games from most recent going backwards
      let streakCount = 0;
      let streakType = null;
      
      // Determine if first (most recent) game is above or below avg
      const lastScore = scores[scores.length - 1];
      const isLastAboveAvg = lastScore >= avg;
      
      // Count consecutive games in same direction (from end)
      for (let i = scores.length - 1; i >= 0; i--) {
        const isAboveAvg = scores[i] >= avg;
        if (isAboveAvg === isLastAboveAvg) {
          streakCount++;
        } else {
          break;
        }
      }
      
      // Only report streaks of 3+ games
      if (streakCount >= 3) {
        streakType = isLastAboveAvg ? 'hot' : 'cold';
      }
      
      return {
        type: streakType,
        count: streakCount,
        consecutive: streakCount >= 2 // At least 2 consecutive in same direction
      };
    },
    
    /**
     * Calculate momentum - how recent games compare to earlier games
     * @param {Array} scores - Array of fantasy scores in chronological order
     * @returns {Object} { recentAvg: number, earlyAvg: number, momentum: number }
     */
    _calculateMomentum: (scores) => {
      if (!scores || scores.length < 3) {
        return { recentAvg: 0, earlyAvg: 0, momentum: 0 };
      }
      
      // Split into halves - most recent half vs earlier half
      const midpoint = Math.floor(scores.length / 2);
      const recentScores = scores.slice(midpoint);
      const earlyScores = scores.slice(0, midpoint);
      
      const recentAvg = recentScores.reduce((a, b) => a + b, 0) / recentScores.length;
      const earlyAvg = earlyScores.reduce((a, b) => a + b, 0) / earlyScores.length;
      
      // Momentum: percentage difference from early to recent
      // Positive = improving, Negative = declining
      const momentum = earlyAvg > 0 ? (recentAvg - earlyAvg) / earlyAvg : 0;
      
      return {
        recentAvg: parseFloat(recentAvg.toFixed(2)),
        earlyAvg: parseFloat(earlyAvg.toFixed(2)),
        momentum: parseFloat(momentum.toFixed(3))
      };
    },
    
    /**
     * Parse weekly data file and extract last 4 games stats
     * @param {Array} data - Excel data with columns: Player, Pos, Team, 1, 2, 3, ..., 17, 18 AVG, TTL
     * @returns {Object} Map of normalized player names to { avg, floor, stdev, games, trend, streak, momentum }
     */
    parseWeeklyData: (data) => {
      if (data.length === 0) {
        console.warn('⚠️  No data rows found in file!');
        return {};
      }
      
      const weeklyMap = {};
      const firstRow = data[0];
      
      // Find week columns - look for numeric columns 1-17
      const weekColumns = [];
      if (data.length > 0) {
        Object.keys(firstRow).forEach(key => {
          // Check if key is a number between 1-17 or matches common week patterns
          const numKey = parseInt(key);
          if (!isNaN(numKey) && numKey >= 1 && numKey <= 17) {
            weekColumns.push({ key, week: numKey });
          }
        });
        // Sort by week number
        weekColumns.sort((a, b) => a.week - b.week);
      }
      
      if (weekColumns.length === 0) {
        console.error('❌ ERROR: No week columns found (expected columns 1-17)');
        console.warn('   Available columns:', Object.keys(firstRow || {}));
        return weeklyMap;
      }
      
      // Determine the last week with data (highest week number found)
      const lastWeek = Math.max(...weekColumns.map(w => w.week));
      // Calculate which weeks are in the "last 4 weeks" range
      const last4WeeksRange = [];
      for (let w = lastWeek - 3; w <= lastWeek; w++) {
        if (w > 0) { // Ensure week is positive
          last4WeeksRange.push(w);
        }
      }
      
      // Track statistics
      let skippedNoName = 0;
      let skippedNormalize = 0;
      let playersWithNoGames = 0;
      let playersWithGames = 0;
      
      data.forEach((row, idx) => {
        const playerName = row.Player || row['Player Name'] || row.Name || '';
        if (!playerName || playerName.trim() === '') {
          skippedNoName++;
          if (idx < 5) {
            console.warn(`⚠️  Row ${idx + 1}: Skipping - no player name found`);
          }
          return;
        }
        
        const normalizedName = DataUtils.normalizePlayerName(playerName);
        if (!normalizedName) {
          skippedNormalize++;
          if (idx < 5) {
            console.warn(`⚠️  Row ${idx + 1}: Skipping "${playerName}" - normalized to empty`);
          }
          return;
        }
        
        const position = row.Pos || row.POS || row.Position || '';
        
        // Extract weekly scores ONLY from the last 4 weeks range
        const weeklyScores = [];
        
        // Only check weeks that are in the last 4 weeks range
        for (let i = weekColumns.length - 1; i >= 0; i--) {
          const weekCol = weekColumns[i];
          
          // Only process weeks that are in the last 4 weeks range
          if (!last4WeeksRange.includes(weekCol.week)) {
            continue; // Skip weeks outside the last 4 weeks
          }
          
          const value = row[weekCol.key];
          
          // Skip BYE weeks, empty cells, and non-numeric values
          if (value === 'BYE' || value === 'bye' || value === '' || value === null || value === undefined) {
            continue;
          }
          
          // Try to parse as number
          const score = parseFloat(value);
          if (!isNaN(score)) {
            weeklyScores.push({ week: weekCol.week, score });
          } else if (idx < 5) {
            // Non-numeric value that's not BYE (only warn for first few)
            console.warn(`⚠️  Row ${idx + 1} Week ${weekCol.week}: Non-numeric value "${value}"`);
          }
        }
        
        // Sort by week number (chronological order)
        weeklyScores.sort((a, b) => a.week - b.week);
        const last4Games = weeklyScores;
        
        if (last4Games.length === 0) {
          // Player didn't play in any of the last 4 weeks
          playersWithNoGames++;
          weeklyMap[normalizedName] = {
            avg: 0,
            floor: 0,
            stdev: 0,
            games: 0,
            last4Scores: [],
            last4Weeks: []
          };
          return;
        }
        
        // Calculate stats from last 4 games
        const scores = last4Games.map(g => g.score);
        const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
        
        // Floor = minimum score from last 4 games (not 60% of avg)
        const floor = Math.min(...scores);
        
        // Standard deviation
        const variance = scores.reduce((sum, s) => sum + Math.pow(s - avg, 2), 0) / scores.length;
        const stdev = Math.sqrt(variance);
        
        // Get position for stdev multiplier (fallback if position not available)
        const stdevMultiplier = { 'QB': 0.25, 'RB': 0.30, 'WR': 0.35, 'TE': 0.35 }[position] || 0.30;
        const adjustedStdev = stdev > 0 ? stdev : (avg * stdevMultiplier);
        
        // NEW: Calculate trend, streak, and momentum metrics
        const trend = DataProcessors.WeeklyDataProcessor._calculateTrend(scores);
        const streak = DataProcessors.WeeklyDataProcessor._calculateStreak(scores, avg);
        const momentum = DataProcessors.WeeklyDataProcessor._calculateMomentum(scores);
        
        weeklyMap[normalizedName] = {
          avg: parseFloat(avg.toFixed(2)),
          floor: parseFloat(floor.toFixed(2)),
          stdev: parseFloat(adjustedStdev.toFixed(2)),
          games: last4Games.length,
          last4Scores: scores,
          last4Weeks: last4Games.map(g => g.week),
          
          // NEW: Trend analysis
          trend_direction: trend.direction,      // 'up', 'down', 'flat'
          trend_strength: trend.strength,        // 0-1, how strong is the trend
          trend_slope: trend.slope,              // Points per week change
          
          // NEW: Streak detection
          streak_type: streak.type,              // 'hot', 'cold', or null
          streak_count: streak.count,            // Number of consecutive games
          
          // NEW: Momentum (recent vs early performance)
          recent_avg: momentum.recentAvg,        // Avg of most recent half
          early_avg: momentum.earlyAvg,          // Avg of earlier half  
          momentum: momentum.momentum            // % difference (positive = improving)
        };
        
        playersWithGames++;
      });
      
      // Log trend summary
      const trendingUp = Object.values(weeklyMap).filter(p => p.trend_direction === 'up').length;
      const trendingDown = Object.values(weeklyMap).filter(p => p.trend_direction === 'down').length;
      const hotStreaks = Object.values(weeklyMap).filter(p => p.streak_type === 'hot').length;
      const coldStreaks = Object.values(weeklyMap).filter(p => p.streak_type === 'cold').length;
      
      console.log(`✓ Weekly data parsed: ${Object.keys(weeklyMap).length} players (${playersWithGames} with games, ${playersWithNoGames} with no games)`);
      console.log(`  📈 Trends: ${trendingUp} up, ${trendingDown} down, ${playersWithGames - trendingUp - trendingDown} flat`);
      console.log(`  🔥 Streaks: ${hotStreaks} hot (3+ above avg), ${coldStreaks} cold (3+ below avg)`);
      
      return weeklyMap;
    }
  },

  /**
   * Snap Count Processor - Parses snap count data with trend and volatility analysis
   * 
   * NEW: Calculates snap trend direction, flags significant changes, and volatility
   */
  SnapCountProcessor: {
    /**
     * Calculate snap trend direction and strength
     * @param {Array} snapPcts - Array of snap percentages in chronological order
     * @returns {Object} { direction: 'increasing'|'decreasing'|'stable', change: number, strength: number }
     */
    _calculateSnapTrend: (snapPcts) => {
      if (!snapPcts || snapPcts.length < 2) {
        return { direction: 'stable', change: 0, strength: 0 };
      }
      
      const n = snapPcts.length;
      
      // Simple linear regression for trend
      const xMean = (n - 1) / 2;
      const yMean = snapPcts.reduce((a, b) => a + b, 0) / n;
      
      let numerator = 0;
      let denominator = 0;
      for (let i = 0; i < n; i++) {
        numerator += (i - xMean) * (snapPcts[i] - yMean);
        denominator += Math.pow(i - xMean, 2);
      }
      
      const slope = denominator !== 0 ? numerator / denominator : 0;
      
      // Total change over the period
      const totalChange = slope * (n - 1);
      
      // Direction: requires at least 5% total change to be considered trending
      let direction = 'stable';
      if (totalChange > 5) {
        direction = 'increasing';
      } else if (totalChange < -5) {
        direction = 'decreasing';
      }
      
      // Strength: normalized change relative to average
      const strength = yMean > 0 ? Math.min(1, Math.abs(totalChange) / yMean) : 0;
      
      return {
        direction,
        change: parseFloat(totalChange.toFixed(1)),
        strength: parseFloat(strength.toFixed(3)),
        slope: parseFloat(slope.toFixed(2))
      };
    },
    
    /**
     * Detect significant recent snap share changes
     * @param {Array} snapPcts - Array of snap percentages in chronological order
     * @param {number} seasonAvg - Season average snap percentage
     * @returns {Object} { hasSignificantChange: boolean, changeAmount: number, changeDirection: string }
     */
    _detectRecentChange: (snapPcts, seasonAvg) => {
      if (!snapPcts || snapPcts.length < 3) {
        return { hasSignificantChange: false, changeAmount: 0, changeDirection: null };
      }
      
      // Compare last 2 weeks to season average
      const last2 = snapPcts.slice(-2);
      const last2Avg = last2.reduce((a, b) => a + b, 0) / last2.length;
      
      const changeAmount = last2Avg - seasonAvg;
      const absChange = Math.abs(changeAmount);
      
      // Flag if recent snap % differs from season by >20%
      const hasSignificantChange = absChange > 20;
      
      let changeDirection = null;
      if (hasSignificantChange) {
        changeDirection = changeAmount > 0 ? 'emerging' : 'declining';
      }
      
      return {
        hasSignificantChange,
        changeAmount: parseFloat(changeAmount.toFixed(1)),
        changeDirection
      };
    },
    
    /**
     * Calculate snap volatility (standard deviation of snap %)
     * @param {Array} snapPcts - Array of snap percentages
     * @returns {Object} { volatility: number, isVolatile: boolean }
     */
    _calculateSnapVolatility: (snapPcts) => {
      if (!snapPcts || snapPcts.length < 2) {
        return { volatility: 0, isVolatile: false };
      }
      
      const mean = snapPcts.reduce((a, b) => a + b, 0) / snapPcts.length;
      const variance = snapPcts.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / snapPcts.length;
      const stdDev = Math.sqrt(variance);
      
      // Consider volatile if std dev > 15%
      const isVolatile = stdDev > 15;
      
      return {
        volatility: parseFloat(stdDev.toFixed(1)),
        isVolatile
      };
    },
    
    parseSnapCounts: (data) => {
      console.log(`Parsing snap counts: ${data.length} rows`);
      const snapMap = {};
      
      // Track stats for logging
      let playersWithData = 0;
      let increasingTrend = 0;
      let decreasingTrend = 0;
      let significantChanges = 0;
      let volatilePlayers = 0;
      
      data.forEach(row => {
        const playerName = row.Player || row.PLAYER || row.player || '';
        if (!playerName) return;
        
        const normalizedName = DataUtils.normalizePlayerName(playerName);
        
        let avgSnaps = parseFloat(row.AVG || row.Avg || row.avg || 0);
        if (avgSnaps > 0 && avgSnaps < 1) avgSnaps = avgSnaps * 100;
        
        // Collect weekly snap percentages with week numbers
        const weeklySnaps = [];
        const weeklySnapDetails = [];
        for (let week = 1; week <= 18; week++) {
          const weekValue = row[week.toString()];
          if (weekValue && weekValue !== 'bye' && weekValue !== 'BYE') {
            let snapPct = parseFloat(weekValue);
            if (!isNaN(snapPct) && snapPct > 0) {
              if (snapPct > 0 && snapPct < 1) snapPct = snapPct * 100;
              weeklySnaps.push(snapPct);
              weeklySnapDetails.push({ week, snapPct });
            }
          }
        }
        
        if (avgSnaps <= 0 && weeklySnaps.length === 0) return;
        
        playersWithData++;
        
        // Calculate last 3 and last 4 averages
        const last3Avg = weeklySnaps.length >= 3 
          ? weeklySnaps.slice(-3).reduce((sum, pct) => sum + pct, 0) / 3 
          : avgSnaps || 0;
          
        const last4Avg = weeklySnaps.length >= 4
          ? weeklySnaps.slice(-4).reduce((sum, pct) => sum + pct, 0) / 4
          : last3Avg;
        
        // NEW: Calculate trend (use last 4 weeks for trend analysis)
        const last4Snaps = weeklySnaps.slice(-4);
        const trend = DataProcessors.SnapCountProcessor._calculateSnapTrend(last4Snaps);
        
        if (trend.direction === 'increasing') increasingTrend++;
        else if (trend.direction === 'decreasing') decreasingTrend++;
        
        // NEW: Detect significant recent changes
        const recentChange = DataProcessors.SnapCountProcessor._detectRecentChange(weeklySnaps, avgSnaps);
        if (recentChange.hasSignificantChange) significantChanges++;
        
        // NEW: Calculate volatility
        const volatility = DataProcessors.SnapCountProcessor._calculateSnapVolatility(weeklySnaps);
        if (volatility.isVolatile) volatilePlayers++;
        
        snapMap[normalizedName] = {
          // Original fields
          season_snap_pct: parseFloat(avgSnaps.toFixed(1)),
          last_3_snap_pct: parseFloat(last3Avg.toFixed(1)),
          weeks_played: weeklySnaps.length,
          
          // NEW: Weekly snap data (for variance calculation in enricher)
          weekly_snaps: weeklySnaps,
          last_4_snap_pct: parseFloat(last4Avg.toFixed(1)),
          
          // NEW: Snap trend analysis
          snap_trend_direction: trend.direction,    // 'increasing', 'decreasing', 'stable'
          snap_trend_change: trend.change,          // Total % change over period
          snap_trend_strength: trend.strength,      // 0-1, normalized strength
          snap_trend_slope: trend.slope,            // % change per week
          
          // NEW: Significant change detection
          has_significant_change: recentChange.hasSignificantChange,
          recent_change_amount: recentChange.changeAmount,
          recent_change_direction: recentChange.changeDirection,  // 'emerging', 'declining', or null
          
          // NEW: Volatility metrics
          snap_volatility: volatility.volatility,    // Standard deviation of snap %
          is_snap_volatile: volatility.isVolatile    // true if std dev > 15%
        };
      });
      
      // Enhanced logging
      console.log(`✓ Snap counts parsed: ${Object.keys(snapMap).length} players`);
      console.log(`  📊 Trends: ${increasingTrend} increasing, ${decreasingTrend} decreasing, ${playersWithData - increasingTrend - decreasingTrend} stable`);
      console.log(`  ⚠️ Significant changes (>20%): ${significantChanges} players`);
      console.log(`  📈 Volatile snap shares (stddev >15%): ${volatilePlayers} players`);
      
      return snapMap;
    }
  }
};

