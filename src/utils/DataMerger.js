import { DataUtils } from './DataUtils';
import { Logger } from './Logger';

export const DataMerger = {
  _loggedVegasDebug: false,  // Track if we've logged Vegas debug info
  createPFRMap: (pfrData) => {
    const pfrMap = {};
    Logger.debug('Creating PFR Map from', pfrData.length, 'players');
    Logger.debug('Sample PFR row:', pfrData[0]);
    
    pfrData.forEach((player, index) => {
      // Try multiple possible column names for player name
      const playerName = player.Player || player['Player'] || player.PLAYER || player.Name || player.NAME || '';
      if (!playerName) {
        if (index < 5) Logger.warn(`PFR row ${index} has no player name. Keys:`, Object.keys(player));
        return;
      }
      
      const normalizedName = DataUtils.normalizePlayerName(playerName);
      if (!normalizedName) {
        if (index < 5) Logger.warn(`PFR row ${index} normalized to empty. Original: "${playerName}"`);
        return;
      }
      
      // Store original name for debugging
      if (index < 5) {
        Logger.debug(`PFR[${index}]: "${playerName}" -> "${normalizedName}"`);
      }
      
      // If we already have this normalized name, log a warning
      if (pfrMap[normalizedName]) {
        Logger.warn(`Duplicate normalized name "${normalizedName}" from "${playerName}" and "${pfrMap[normalizedName]._originalName || 'previous'}"`);
      }
      
      pfrMap[normalizedName] = {
        _originalName: playerName, // For debugging
        games_played: player.G || player.GP || player.Games || 0,
        games_started: player.GS || player['GS'] || 0,
        position: player.FantPos || player.Pos || player.POS || player.Position || '',
        age: player.Age || player.AGE || 0,
        pass_cmp: player.Cmp || player.CMP || player['Cmp'] || 0,
        pass_att: player['Att'] || player.Att || player.ATT || player['Pass Att'] || 0,
        pass_yds: player['Yds'] || player.Yds || player.YDS || player['Pass Yds'] || 0,
        pass_td: player['TD'] || player.TD || player['Pass TD'] || 0,
        pass_int: player.Int || player.INT || player['Int'] || 0,
        rush_att: player['Att_1'] || player['Rush Att'] || player['RushAtt'] || 0,
        rush_yds: player['Yds_1'] || player['Rush Yds'] || player['RushYds'] || 0,
        rush_ypa: player['Y/A'] || player['Y/A_1'] || player['Rush Y/A'] || 0,
        rush_td: player['TD_1'] || player['Rush TD'] || player['RushTD'] || 0,
        targets: player.Tgt || player.TGT || player.Targets || player.TARGETS || 0,
        receptions: player.Rec || player.REC || player.Receptions || player.RECEPTIONS || 0,
        rec_yds: player['Yds_2'] || player['Rec Yds'] || player['RecYds'] || 0,
        rec_ypr: player['Y/R'] || player['Y/R_2'] || player['Rec Y/R'] || 0,
        rec_td: player['TD_2'] || player['Rec TD'] || player['RecTD'] || 0,
        fumbles: player.Fmb || player.FMB || player.Fumbles || player.FUMBLES || 0,
        fumbles_lost: player.FL || player['FL'] || player['Fum Lost'] || player['FumLost'] || 0,
        total_td: player['TD_3'] || player['Total TD'] || player['TotalTD'] || 0,
        two_pt_made: player['2PM'] || player['2PM'] || player['2PT'] || 0,
        fant_pt: player.FantPt || player['FantPt'] || player['Fantasy Points'] || player.FPTS || 0,
        ppr: player.PPR || player['PPR'] || 0,
        dk_pt: player.DKPt || player['DKPt'] || player['DK Points'] || 0,
        vbd: player.VBD || player['VBD'] || 0,
        pos_rank: player.PosRank || player['PosRank'] || player['Position Rank'] || 0
      };
    });
    
    Logger.info(`PFR Map created with ${Object.keys(pfrMap).length} unique normalized names`);
    Logger.debug('Sample normalized names:', Object.keys(pfrMap).slice(0, 10));
    return pfrMap;
  },

  createFantasyProsMap: (fpData) => {
    const fpMap = {};
    ['QB', 'RB', 'WR', 'TE', 'DST'].forEach(pos => {
      if (fpData[pos]) {
        fpData[pos].forEach(player => {
          const normalizedName = DataUtils.normalizePlayerName(player.player);
          fpMap[normalizedName] = player.fpts;
          
          if (pos === 'DST') {
            const teamAbbr = DataUtils.normalizeTeamName(player.player);
            if (teamAbbr !== player.player) {
              fpMap[teamAbbr.toLowerCase()] = player.fpts;
            }
          }
        });
      }
    });
    return fpMap;
  },

  mergePlayerData: (yahooRow, pfrMap, fpMap, vegasData, defenseRankings, recentGamesMap, snapCountMap) => {
    // Try multiple ways to get Yahoo player name
    let yahooPlayerName = '';
    if (yahooRow['First Name'] || yahooRow['Last Name']) {
      const firstName = (yahooRow['First Name'] || '').trim();
      const lastName = (yahooRow['Last Name'] || '').trim();
      yahooPlayerName = `${firstName} ${lastName}`.trim();
    }
    
    // Fallback to other possible column names
    if (!yahooPlayerName) {
      yahooPlayerName = yahooRow.Player || yahooRow.Name || yahooRow.PLAYER || yahooRow.NAME || 
                        yahooRow['Player Name'] || yahooRow['Full Name'] || '';
    }
    
    const normalizedName = DataUtils.normalizePlayerName(yahooPlayerName);
    const position = yahooRow.Position || yahooRow.POS || yahooRow.Pos || '';
    const playerTeam = yahooRow.Team || yahooRow.TEAM || '';
    const opponent = yahooRow.Opponent || yahooRow.OPP || yahooRow.Opp || '';
    
    const gameInfo = yahooRow.Game || yahooRow.game || yahooRow.GAME || '';
    let homeAway = 'Home';
    
    if (gameInfo && gameInfo.includes('@')) {
      const [awayTeam] = gameInfo.split('@');
      const isAway = awayTeam.trim().toUpperCase() === playerTeam.toUpperCase();
      homeAway = isAway ? 'Away' : 'Home';
    }
    
    const isDef = position === 'DEF' || position === 'D/ST' || position === 'DST';
    
    // Try to find PFR match
    let pfrStats = {};
    if (!isDef) {
      pfrStats = pfrMap[normalizedName] || {};
      
      // If no match found, try some fuzzy matching
      if (!pfrStats.games_played && normalizedName) {
        // Try matching without middle initials
        const nameParts = normalizedName.split(' ');
        if (nameParts.length > 2) {
          const firstLast = `${nameParts[0]} ${nameParts[nameParts.length - 1]}`;
          pfrStats = pfrMap[firstLast] || {};
        }
      }
    }
    
    let fpProjection = fpMap[normalizedName];
    
    if (isDef && fpProjection === undefined && playerTeam) {
      fpProjection = fpMap[playerTeam.toLowerCase()];
    }
    
    const fpProjectionFound = fpProjection !== undefined;
    
    // Normalize team name to match how Vegas data is keyed
    const normalizedTeam = DataUtils.normalizeTeamName(playerTeam);
    const teamVegas = vegasData ? (vegasData[normalizedTeam] || vegasData[playerTeam] || {}) : {};
    
    // Debug: Log first few players to check Vegas data matching
    if (vegasData && !DataMerger._loggedVegasDebug) {
      console.log('=== VEGAS DATA DEBUG ===');
      console.log('Vegas data keys:', Object.keys(vegasData));
      console.log('Sample lookup:', { playerTeam, normalizedTeam, found: !!teamVegas.game_total, teamVegas });
      DataMerger._loggedVegasDebug = true;
    }
    
    let oppRank = 50;
    if (defenseRankings && opponent) {
      const normalizedOpp = DataUtils.normalizeTeamName(opponent);
      const oppRankings = defenseRankings[normalizedOpp];
      if (oppRankings && oppRankings[position]) {
        oppRank = oppRankings[position];
      }
    }
    
    const recentStats = recentGamesMap ? recentGamesMap[normalizedName] : null;
    const snapStats = snapCountMap ? snapCountMap[normalizedName] : null;
    
    const games = pfrStats.games_played || 1;
    const rushAtt = pfrStats.rush_att || 0;
    const recs = pfrStats.receptions || 0;
    const targets = pfrStats.targets || 0;
    
    // Projection priority: FantasyPros ONLY
    // If player is NOT in FantasyPros projections, use 0 (no fallback to PFR stats)
    // This prevents injured/out players from getting projections based on old stats
    let projection = 0;
    
    // Check if player exists in FantasyPros map
    // If fpProjection is undefined, player is NOT in FantasyPros → use 0
    // If fpProjection is 0, player IS in FantasyPros but projected 0 → use 0
    // If fpProjection > 0, player IS in FantasyPros with projection → use it
    if (fpProjectionFound) {
      // Player exists in FantasyPros map (even if value is 0)
      projection = fpProjection > 0 ? fpProjection : 0;
    } else {
      // Player NOT in FantasyPros map at all → use 0 (no PFR fallback)
      projection = 0;
    }
    
    // Check for injury status - try multiple possible column names
    const injuryStatus = yahooRow['Injury Status'] || yahooRow['InjuryStatus'] || 
                         yahooRow['Injury'] || yahooRow['Status'] || 
                         yahooRow['INJURY STATUS'] || yahooRow['INJURY'] || 
                         yahooRow['Starting'] || yahooRow['STARTING'] || ''; // Sometimes "Starting" field indicates status
    
    // Normalize injury status to uppercase for easier checking
    const normalizedInjuryStatus = injuryStatus.toString().trim().toUpperCase();
    
    // Determine if player is out/injured
    // Check for common injury/out indicators
    const isInjured = normalizedInjuryStatus === 'OUT' || 
                      normalizedInjuryStatus === 'IR' ||
                      normalizedInjuryStatus === 'INJURED' ||
                      normalizedInjuryStatus === 'DNP' ||
                      normalizedInjuryStatus === 'DID NOT PARTICIPATE' ||
                      normalizedInjuryStatus.includes('OUT') ||
                      normalizedInjuryStatus.includes('INJURED') ||
                      normalizedInjuryStatus.includes('IR');
    
    // Also check if "Starting" field indicates they're not starting (but not necessarily injured)
    const isNotStarting = normalizedInjuryStatus === 'NO' || 
                          normalizedInjuryStatus === 'N' ||
                          normalizedInjuryStatus === 'FALSE' ||
                          normalizedInjuryStatus === '0';
    
    return {
      player_name: yahooPlayerName,
      position: position || pfrStats.position || '',
      team: playerTeam,
      opponent: opponent,
      home_away: homeAway,
      salary: yahooRow.Salary || 0,
      yahoo_projection: projection,
      injury_status: injuryStatus,
      is_injured: isInjured,
      is_not_starting: isNotStarting,
      games_played: games,
      games_started: pfrStats.games_started || 0,
      age: pfrStats.age || 0,
      snap_pct_season: snapStats ? snapStats.season_snap_pct : '',
      snap_pct_last_3: snapStats ? snapStats.last_3_snap_pct : '',
      pass_completions: pfrStats.pass_cmp || 0,
      pass_attempts: pfrStats.pass_att || 0,
      pass_yards: pfrStats.pass_yds || 0,
      pass_td: pfrStats.pass_td || 0,
      pass_int: pfrStats.pass_int || 0,
      rush_att_season: rushAtt,
      rush_yards: pfrStats.rush_yds || 0,
      rush_ypa: pfrStats.rush_ypa || 0,
      rush_td: pfrStats.rush_td || 0,
      targets_season: targets,
      receptions_season: recs,
      rec_yards: pfrStats.rec_yds || 0,
      rec_ypr: pfrStats.rec_ypr || 0,
      rec_td: pfrStats.rec_td || 0,
      fumbles: pfrStats.fumbles || 0,
      fumbles_lost: pfrStats.fumbles_lost || 0,
      total_tds_season: pfrStats.total_td || 0,
      season_fant_pt: pfrStats.fant_pt || 0,
      season_ppr: pfrStats.ppr || 0,
      vbd: pfrStats.vbd || 0,
      position_rank: pfrStats.pos_rank || 0,
      touches_per_game: games > 0 ? ((rushAtt + recs) / games).toFixed(1) : 0,
      targets_per_game: games > 0 ? (targets / games).toFixed(1) : 0,
      fant_ppg: games > 0 ? (pfrStats.fant_pt / games).toFixed(1) : 0,
      game_total: teamVegas.game_total || '',
      spread: teamVegas.spread || '',
      team_total: teamVegas.team_total || 0,
      last_4_avg: recentStats ? recentStats.avg : '',
      last_4_min: recentStats ? recentStats.floor : '',
      last_4_stdev: recentStats ? recentStats.stdev : '',
      opp_rank_vs_pos: oppRank,
      projected_points: projection,
      floor_points: 0,
      value: 0,
      floor_value: 0,
      cash_score: 0,
      cash_tier: '',
      pfr_matched: isDef ? 'N/A (DEF)' : !!pfrStats.games_played,
      fp_matched: fpProjectionFound, // Use the found flag, not the value (0 is falsy but still means player exists)
      recent_matched: !!recentStats,
      snap_matched: !!snapStats
    };
  },

  // Track whether we've already emitted a full unmatched-players analysis for this session.
  // Subsequent merges will log only a compact summary to reduce console noise.
  _hasLoggedUnmatchedDetail: false,

  performMerge: (yahooData, pfrData, fpData, vegasData, defenseRankings, recentGames, snapCounts) => {
    Logger.info('\n===== STARTING MERGE =====');
    Logger.debug('Yahoo data:', yahooData.length, 'rows');
    Logger.debug('PFR data:', pfrData.length, 'rows');
    Logger.debug('Sample Yahoo row:', yahooData[0]);
    
    // Reset debug flag for new merge
    DataMerger._loggedVegasDebug = false;
    
    // Log Vegas data structure
    if (vegasData) {
      console.log('=== VEGAS DATA RECEIVED IN MERGE ===');
      console.log('Vegas data type:', typeof vegasData);
      console.log('Vegas data keys:', Object.keys(vegasData));
      if (Object.keys(vegasData).length > 0) {
        const firstKey = Object.keys(vegasData)[0];
        console.log('Sample Vegas entry:', firstKey, vegasData[firstKey]);
      }
    } else {
      console.log('⚠️ No Vegas data received in merge');
    }
    
    const pfrMap = DataMerger.createPFRMap(pfrData);
    const fpMap = DataMerger.createFantasyProsMap(fpData);
    
    // Handle both old format (position-based) and new format (single weekly file)
    const recentMap = {};
    if (recentGames) {
      // Check if it's the new format (single map with all players)
      if (recentGames.avg !== undefined || recentGames.floor !== undefined) {
        // This is actually a player entry, not the format we expect
        // Fall through to position-based check
      } else if (Object.keys(recentGames).some(key => !['QB', 'RB', 'WR', 'TE'].includes(key))) {
        // New format: single map with all players (from WeeklyDataProcessor)
        Object.assign(recentMap, recentGames);
      } else {
        // Old format: position-based (from RecentGamesProcessor)
        ['QB', 'RB', 'WR', 'TE'].forEach(pos => {
          if (recentGames[pos]) {
            Object.assign(recentMap, recentGames[pos]);
          }
        });
      }
    }
    
    const snapMap = snapCounts || {};
    
    // Debug matching
    let matchCount = 0;
    let unmatchedPlayers = [];
    const pfrNormalizedNames = Object.keys(pfrMap);
    
    const merged = yahooData.map((row, index) => {
      const result = DataMerger.mergePlayerData(row, pfrMap, fpMap, vegasData, defenseRankings, recentMap, snapMap);
      
      // CRITICAL SAFETY CHECK: If player is NOT in FantasyPros, ALWAYS force projection to 0
      // This prevents any fallback logic from giving them a projection
      // Do this for ALL non-defense players, regardless of current projection value
      if (!result.fp_matched && result.position !== 'DEF' && result.position !== 'D/ST' && result.position !== 'DST') {
        // ALWAYS set to 0 if not in FantasyPros - no exceptions
        if (result.yahoo_projection !== 0 || result.projected_points !== 0) {
          Logger.warn(`⚠️  FORCING PROJECTION TO 0: ${result.player_name} (${result.position}) - Not in FantasyPros. Had: yahoo=${result.yahoo_projection}, projected=${result.projected_points}`);
        }
        result.yahoo_projection = 0;
        result.projected_points = 0;
      }
      
      // Track matches for debugging
      if (result.pfr_matched && result.pfr_matched !== 'N/A (DEF)') {
        matchCount++;
      } else if (result.position !== 'DEF' && result.position !== 'D/ST' && result.position !== 'DST') {
        // Only track non-defense unmatched players
        const normalized = DataUtils.normalizePlayerName(result.player_name);
        unmatchedPlayers.push({
          yahooName: result.player_name,
          normalized: normalized,
          position: result.position,
          team: result.team
        });
      }
      
      // Log first few for debugging
      if (index < 5) {
        const normalized = DataUtils.normalizePlayerName(result.player_name);
        Logger.debug(`Yahoo[${index}]: "${result.player_name}" -> "${normalized}" | Matched: ${result.pfr_matched}`);
      }
      
      return result;
    });
    
    Logger.info(`===== MERGE COMPLETE: ${merged.length} players =====`);
    Logger.info(`PFR Matches: ${matchCount}/${merged.length} (${((matchCount/merged.length)*100).toFixed(1)}%)`);
    Logger.debug(`PFR Data: ${pfrData.length} players, ${pfrNormalizedNames.length} unique normalized names`);
    Logger.debug(`Yahoo Data: ${yahooData.length} players`);
    Logger.debug(`Unmatched: ${unmatchedPlayers.length} players`);
    
    // Analyze unmatched players
    if (unmatchedPlayers.length > 0) {
      const dataMergerRef = DataMerger; // alias for accessing shared flags

      if (!dataMergerRef._hasLoggedUnmatchedDetail) {
        // First time this session: log the full detailed analysis
        Logger.group('\n===== UNMATCHED PLAYERS ANALYSIS =====');
        
        // Group by position
        const byPosition = {};
        unmatchedPlayers.forEach(p => {
          if (!byPosition[p.position]) byPosition[p.position] = [];
          byPosition[p.position].push(p);
        });
        
        Logger.debug('\nUnmatched by Position:');
        Object.keys(byPosition).sort().forEach(pos => {
          Logger.debug(`  ${pos}: ${byPosition[pos].length} players`);
        });
        
        // Try to find close matches
        Logger.debug('\nChecking for close name matches...');
        let foundCloseMatches = 0;
        const closeMatches = [];
        
        unmatchedPlayers.slice(0, 20).forEach(unmatched => {
          const firstName = unmatched.normalized.split(' ')[0];
          const lastName = unmatched.normalized.split(' ').slice(-1)[0];
          
          // Look for exact first name + last name matches (might have middle name in PFR)
          const potentialMatches = pfrNormalizedNames.filter(pfrName => {
            const pfrParts = pfrName.split(' ');
            const pfrFirst = pfrParts[0];
            const pfrLast = pfrParts[pfrParts.length - 1];
            return pfrFirst === firstName && pfrLast === lastName && pfrName !== unmatched.normalized;
          });
          
          if (potentialMatches.length > 0) {
            foundCloseMatches++;
            closeMatches.push({
              yahoo: unmatched.yahooName,
              yahooNormalized: unmatched.normalized,
              pfrMatches: potentialMatches,
              pfrOriginal: potentialMatches.map(name => pfrMap[name]._originalName)
            });
          }
        });
        
        if (closeMatches.length > 0) {
          Logger.debug(`\nFound ${closeMatches.length} potential close matches (same first/last name, different middle):`);
          closeMatches.slice(0, 10).forEach(match => {
            Logger.debug(`  "${match.yahoo}" (${match.yahooNormalized})`);
            Logger.debug(`    -> PFR: ${match.pfrOriginal.join(', ')}`);
          });
        }
        
        // Show sample unmatched players
        Logger.debug('\nSample unmatched players (first 15):');
        unmatchedPlayers.slice(0, 15).forEach((sample, idx) => {
          Logger.debug(`  ${idx + 1}. "${sample.yahooName}" (${sample.position}, ${sample.team}) -> "${sample.normalized}"`);
          
          // Check for partial matches
          const firstName = sample.normalized.split(' ')[0];
          const partialMatches = pfrNormalizedNames.filter(key => 
            key.startsWith(firstName) || key.includes(firstName)
          ).slice(0, 3);
          
          if (partialMatches.length > 0) {
            Logger.debug(`      Partial matches: ${partialMatches.join(', ')}`);
          }
        });
        
        // Check if unmatched players might be in PFR with different formatting
        Logger.debug('\nChecking if unmatched names exist in PFR with different formatting...');
        let formatMatches = 0;
        unmatchedPlayers.slice(0, 30).forEach(unmatched => {
          // Try variations
          const variations = [
            unmatched.normalized,
            unmatched.normalized.replace(/\s+/g, ''),
            unmatched.normalized.split(' ').reverse().join(' ')
          ];
          
          for (const variation of variations) {
            if (pfrNormalizedNames.includes(variation)) {
              formatMatches++;
              Logger.debug(`  Found: "${unmatched.yahooName}" -> "${variation}" exists in PFR`);
              break;
            }
          }
        });
        
        if (formatMatches === 0) {
          Logger.debug('  No format variations found. These players likely don\'t exist in PFR data.');
        }
        
        // Summary
        Logger.info('\n===== SUMMARY =====');
        Logger.info(`Total Yahoo Players: ${yahooData.length}`);
        Logger.info(`Total PFR Players: ${pfrData.length}`);
        Logger.info(`Difference: ${yahooData.length - pfrData.length} players`);
        Logger.info(`Matched: ${matchCount} (${((matchCount/merged.length)*100).toFixed(1)}%)`);
        Logger.info(`Unmatched: ${unmatchedPlayers.length} (${((unmatchedPlayers.length/merged.length)*100).toFixed(1)}%)`);
        Logger.debug(`\nLikely reasons for unmatched:`);
        Logger.debug(`  1. Player not in PFR dataset (${yahooData.length - pfrData.length} fewer players in PFR)`);
        Logger.debug(`  2. Inactive/IR players excluded from PFR`);
        Logger.debug(`  3. Name normalization differences`);
        Logger.debug(`  4. Practice squad/backup players not tracked in PFR`);
        Logger.groupEnd();

        dataMergerRef._hasLoggedUnmatchedDetail = true;
      } else {
        // Subsequent merges: log only a concise unmatched summary
        Logger.info('\n===== UNMATCHED SUMMARY (compact) =====');
        Logger.info(`Unmatched players: ${unmatchedPlayers.length} (${((unmatchedPlayers.length/merged.length)*100).toFixed(1)}%)`);

        // Group by position but keep it brief
        const byPosition = {};
        unmatchedPlayers.forEach(p => {
          if (!byPosition[p.position]) byPosition[p.position] = 0;
          byPosition[p.position] += 1;
        });

        Logger.info('Unmatched by Position:');
        Object.keys(byPosition).sort().forEach(pos => {
          Logger.info(`  ${pos}: ${byPosition[pos]} players`);
        });
      }
    }
    
    return merged;
  }
};

