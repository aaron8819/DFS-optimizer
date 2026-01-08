/**
 * DataEnricher - Enrich Player Data with Role Stability Metrics and Cash Scores
 * 
 * Adds role stability metrics, uncertainty estimates, and cash game scores to merged player data.
 * 
 * MISSING DATA PENALTY: Players without snap/usage data are penalized, not given neutral scores.
 * Most players should have this data - missing data is a red flag for cash games.
 * 
 * Penalties when data unavailable:
 * - snap_stability_score: defaults to 0.25 (penalized - indicates unknown role)
 * - role_volatility: defaults to 0.70 (high volatility assumed)
 * - target_share: calculated from available data or defaults to 0
 * - touch_share: calculated from available data or defaults to 0
 * - projection_low/high/floor: calculated using position-specific heuristics
 */

import { CASH_GAME_CONFIG, getProjectionUncertainty, getFloorMultiplier } from '../config/CashGameConfig.js';
import { CashScoreCalculator } from '../scoring/CashScoreCalculator.js';

// Extract config constants for cleaner code
const ROLE_CONFIG = CASH_GAME_CONFIG.roleStability;
const RZ_CONFIG = CASH_GAME_CONFIG.redZone;

export class DataEnricher {
  /**
   * Enrich merged player data with role stability, uncertainty metrics, AND cash game scores
   * @param {Array} mergedData - Merged player data from DataMerger
   * @param {Object} snapCounts - Optional snap count data by player
   * @param {Object} weeklyData - Optional weekly performance data
   * @param {Object} redZoneData - Optional red zone data by normalized player name
   * @returns {Array} Enriched player data with all scores calculated
   */
  static enrich(mergedData, snapCounts = null, weeklyData = null, redZoneData = null) {
    if (!mergedData || mergedData.length === 0) {
      return [];
    }

    // Calculate data context ONCE for dynamic scaling of scores across all players
    const dataContext = CashScoreCalculator.calculateDataContext(mergedData);
    
    console.log('=== DATA ENRICHER: Calculating scores for all players ===');
    console.log('Data context:', dataContext);

    // Track game script adjustments for logging
    const gameScriptAdjustments = [];

    // Track red zone enrichment stats
    let redZoneMatchCount = 0;

    // Track players penalized for missing snap/usage data
    const missingDataPenalties = [];

    const enrichedData = mergedData.map(player => {
      // Enrich with red zone data if available
      const playerWithRedZone = DataEnricher._enrichWithRedZone(player, redZoneData);
      if (playerWithRedZone.rz_total_td !== undefined) {
        redZoneMatchCount++;
      }

      // Calculate adjusted floor points with game script boosts AND red zone adjustments
      const { floorPoints, multiplierInfo } = DataEnricher.calculateAdjustedFloorPoints(playerWithRedZone);
      
      // Calculate game environment score
      const gameEnvResult = DataEnricher.calculateGameEnvironmentScore(playerWithRedZone);
      
      // Track significant adjustments for logging (both positive and negative)
      if (multiplierInfo && Math.abs(multiplierInfo.boost) > 0.005) {
        gameScriptAdjustments.push({
          player: playerWithRedZone.player_name,
          position: playerWithRedZone.position,
          team: playerWithRedZone.team,
          boost: multiplierInfo.boost,
          baseMultiplier: multiplierInfo.baseMultiplier,
          adjustedMultiplier: multiplierInfo.multiplier,
          reasons: multiplierInfo.reasons,
          gameEnvScore: gameEnvResult.score,
          gameEnvTier: gameEnvResult.tier
        });
      }

      // Calculate role volatility first (needed for uncertainty calculation)
      const { volatility: roleVolatility, missingData: volatilityMissingData } = 
        DataEnricher._calculateRoleVolatilityWithFlag(playerWithRedZone, weeklyData);
      
      // Calculate snap stability with missing data flag
      const { stability: snapStability, missingData: snapMissingData } = 
        DataEnricher._calculateSnapStabilityWithFlag(playerWithRedZone, snapCounts);
      
      // Track players with missing data (may be penalized or returning starters)
      if (snapMissingData || volatilityMissingData) {
        const projection = DataEnricher._parseFloat(playerWithRedZone.projected_points) || 0;
        const isReturningStarter = projection >= 10; // Same threshold as in calculations
        
        missingDataPenalties.push({
          player: playerWithRedZone.player_name,
          position: playerWithRedZone.position,
          team: playerWithRedZone.team,
          projection: projection,
          isReturningStarter: isReturningStarter,
          missingSnap: snapMissingData,
          missingVolatility: volatilityMissingData,
          snapStability: snapStability,
          roleVolatility: roleVolatility
        });
      }
      
      // Extract trend metrics from weekly data (NEW: trend direction, streaks, momentum)
      const trendMetrics = DataEnricher._extractTrendMetrics(playerWithRedZone, weeklyData);
      const trendBoost = DataEnricher._calculateTrendBoost(trendMetrics);
      
      // Extract snap trend metrics from snap count data (NEW: snap trend, significant changes)
      const snapTrendMetrics = DataEnricher._extractSnapTrendMetrics(playerWithRedZone, snapCounts);
      const snapTrendBoost = DataEnricher._calculateSnapTrendBoost(snapTrendMetrics);
      
      // Create interim player object with role_volatility for uncertainty calculation
      const playerForUncertainty = {
        ...playerWithRedZone,
        role_volatility: roleVolatility
      };
      
      // Calculate adjusted uncertainty once (uses opponent rank and role volatility)
      const uncertaintyResult = DataEnricher._calculateAdjustedUncertainty(playerForUncertainty);
      
      // First add role stability metrics and adjusted floor
      const withRoleMetrics = {
        ...playerWithRedZone,
        
        // Game script adjusted floor
        floor_points: floorPoints,
        floor_multiplier: multiplierInfo?.multiplier || getFloorMultiplier(playerWithRedZone.position),
        floor_multiplier_boost: multiplierInfo?.boost || 0,
        game_script_reasons: multiplierInfo?.reasons || [],
        
        // Game environment score (composite)
        game_environment_score: gameEnvResult.score,
        game_environment_tier: gameEnvResult.tier,
        game_environment_factors: gameEnvResult.factors,
        
        // Role stability metrics (now includes red zone boost and trend boost)
        snap_stability_score: snapStability,
        snap_data_missing: snapMissingData,
        role_volatility: roleVolatility,
        volatility_data_missing: volatilityMissingData,
        target_share: DataEnricher._calculateTargetShare(playerWithRedZone),
        touch_share: DataEnricher._calculateTouchShare(playerWithRedZone),
        role_stability_rz_boost: DataEnricher._calculateRedZoneRoleBoost(playerWithRedZone),
        
        // NEW: Weekly performance trend analysis metrics
        trend_direction: trendMetrics?.trend_direction || 'flat',
        trend_strength: trendMetrics?.trend_strength || 0,
        trend_slope: trendMetrics?.trend_slope || 0,
        streak_type: trendMetrics?.streak_type || null,
        streak_count: trendMetrics?.streak_count || 0,
        momentum: trendMetrics?.momentum || 0,
        recent_avg: trendMetrics?.recent_avg || null,
        early_avg: trendMetrics?.early_avg || null,
        trend_boost: trendBoost,
        
        // NEW: Snap count trend analysis metrics
        snap_trend_direction: snapTrendMetrics?.snap_trend_direction || 'stable',
        snap_trend_change: snapTrendMetrics?.snap_trend_change || 0,
        snap_trend_strength: snapTrendMetrics?.snap_trend_strength || 0,
        has_significant_snap_change: snapTrendMetrics?.has_significant_change || false,
        recent_snap_change_amount: snapTrendMetrics?.recent_change_amount || 0,
        recent_snap_change_direction: snapTrendMetrics?.recent_change_direction || null,
        snap_volatility: snapTrendMetrics?.snap_volatility || 0,
        is_snap_volatile: snapTrendMetrics?.is_snap_volatile || false,
        snap_trend_boost: snapTrendBoost,
        
        // Combined role stability score (used by CashScoreCalculator)
        // Combines snap stability, volatility (inverted), performance trend, and snap trend
        role_stability_score: DataEnricher._calculateCombinedRoleStability(
          snapStability, roleVolatility, trendBoost, snapTrendBoost
        ),
        
        // Uncertainty adjustment factors (visibility for debugging)
        uncertainty_base_stddev: uncertaintyResult.baseStdDev,
        uncertainty_adjusted_stddev: uncertaintyResult.adjustedStdDev,
        uncertainty_multiplier: uncertaintyResult.multiplier,
        uncertainty_factors: uncertaintyResult.factors,
        
        // Projection uncertainty (now with adjusted stdDev)
        projection_low: DataEnricher._estimateProjectionLow(playerForUncertainty, uncertaintyResult),
        projection_high: DataEnricher._estimateProjectionHigh(playerForUncertainty, uncertaintyResult),
        projection_floor: DataEnricher._estimateProjectionFloor(playerForUncertainty, uncertaintyResult)
      };

      // Then calculate cash game scores (floor_value, value, cash_score, cash_tier)
      // Note: floor_points is already set, so CashScoreCalculator will use it
      const scores = CashScoreCalculator.calculatePlayerScores(withRoleMetrics, { dataContext });
      
      return {
        ...withRoleMetrics,
        ...scores
      };
    });

    // Log game script adjustments summary
    if (gameScriptAdjustments.length > 0) {
      // Separate positive and negative adjustments
      const positiveAdj = gameScriptAdjustments.filter(a => a.boost > 0).sort((a, b) => b.boost - a.boost);
      const negativeAdj = gameScriptAdjustments.filter(a => a.boost < 0).sort((a, b) => a.boost - b.boost);
      
      console.log('=== GAME SCRIPT FLOOR ADJUSTMENTS ===');
      
      if (positiveAdj.length > 0) {
        console.log(`\n📈 ${positiveAdj.length} players received POSITIVE floor boosts:`);
        positiveAdj.slice(0, 8).forEach(adj => {
          console.log(`  ${adj.player} (${adj.position}, ${adj.team}): ${adj.baseMultiplier.toFixed(2)} → ${adj.adjustedMultiplier.toFixed(2)} (+${(adj.boost * 100).toFixed(1)}%) | Env: ${adj.gameEnvScore} (${adj.gameEnvTier})`);
          adj.reasons.forEach(r => console.log(`    └─ ${r}`));
        });
        if (positiveAdj.length > 8) {
          console.log(`  ... and ${positiveAdj.length - 8} more players with positive adjustments`);
        }
      }
      
      if (negativeAdj.length > 0) {
        console.log(`\n📉 ${negativeAdj.length} players received NEGATIVE floor adjustments:`);
        negativeAdj.slice(0, 5).forEach(adj => {
          console.log(`  ${adj.player} (${adj.position}, ${adj.team}): ${adj.baseMultiplier.toFixed(2)} → ${adj.adjustedMultiplier.toFixed(2)} (${(adj.boost * 100).toFixed(1)}%) | Env: ${adj.gameEnvScore} (${adj.gameEnvTier})`);
          adj.reasons.forEach(r => console.log(`    └─ ${r}`));
        });
        if (negativeAdj.length > 5) {
          console.log(`  ... and ${negativeAdj.length - 5} more players with negative adjustments`);
        }
      }
    }

    // Log game environment score distribution
    const envScores = enrichedData.map(p => p.game_environment_score).filter(s => s !== undefined);
    if (envScores.length > 0) {
      const avgEnv = envScores.reduce((a, b) => a + b, 0) / envScores.length;
      const eliteCount = enrichedData.filter(p => p.game_environment_tier === 'elite').length;
      const goodCount = enrichedData.filter(p => p.game_environment_tier === 'good').length;
      const poorCount = enrichedData.filter(p => p.game_environment_tier === 'poor').length;
      
      console.log('\n=== GAME ENVIRONMENT SCORES ===');
      console.log(`Average: ${avgEnv.toFixed(1)} | Elite: ${eliteCount} | Good: ${goodCount} | Poor: ${poorCount}`);
    }

    // Log red zone enrichment summary
    if (redZoneData && Object.keys(redZoneData).length > 0) {
      console.log('\n=== RED ZONE DATA ENRICHMENT ===');
      console.log(`Matched ${redZoneMatchCount}/${mergedData.length} players with red zone data`);
      
      // Show top RZ players by position
      const topRZPlayers = enrichedData
        .filter(p => p.rz_total_td > 0)
        .sort((a, b) => (b.rz_td_per_game || 0) - (a.rz_td_per_game || 0))
        .slice(0, 5);
      
      if (topRZPlayers.length > 0) {
        console.log('Top RZ TD/Game:');
        topRZPlayers.forEach(p => {
          console.log(`  ${p.player_name} (${p.position}): ${p.rz_td_per_game?.toFixed(2)} TD/G, ${p.rz_total_td} total TDs`);
        });
      }
    }

    // Log uncertainty adjustment summary
    const uncertaintyConfig = CASH_GAME_CONFIG.uncertaintyAdjustments;
    if (uncertaintyConfig?.enabled) {
      const playersWithHighUncertainty = enrichedData
        .filter(p => p.uncertainty_multiplier > 1.10)
        .sort((a, b) => b.uncertainty_multiplier - a.uncertainty_multiplier);
      
      const playersWithLowUncertainty = enrichedData
        .filter(p => p.uncertainty_multiplier < 0.95)
        .sort((a, b) => a.uncertainty_multiplier - b.uncertainty_multiplier);
      
      console.log('\n=== UNCERTAINTY ADJUSTMENTS ===');
      console.log(`Avg uncertainty multiplier: ${(enrichedData.reduce((sum, p) => sum + (p.uncertainty_multiplier || 1), 0) / enrichedData.length).toFixed(3)}`);
      
      if (playersWithHighUncertainty.length > 0) {
        console.log(`\n📊 ${playersWithHighUncertainty.length} players with HIGHER uncertainty (>10% boost):`);
        playersWithHighUncertainty.slice(0, 5).forEach(p => {
          const factors = p.uncertainty_factors || {};
          console.log(`  ${p.player_name} (${p.position}): ${p.uncertainty_base_stddev?.toFixed(2)} → ${p.uncertainty_adjusted_stddev?.toFixed(2)} (×${p.uncertainty_multiplier?.toFixed(2)})`);
          console.log(`    └─ Opponent: ×${factors.opponent?.toFixed(2)} | Volatility: ×${factors.volatility?.toFixed(2)}`);
        });
        if (playersWithHighUncertainty.length > 5) {
          console.log(`  ... and ${playersWithHighUncertainty.length - 5} more players with high uncertainty`);
        }
      }
      
      if (playersWithLowUncertainty.length > 0) {
        console.log(`\n📉 ${playersWithLowUncertainty.length} players with LOWER uncertainty (<5% reduction):`);
        playersWithLowUncertainty.slice(0, 3).forEach(p => {
          const factors = p.uncertainty_factors || {};
          console.log(`  ${p.player_name} (${p.position}): ${p.uncertainty_base_stddev?.toFixed(2)} → ${p.uncertainty_adjusted_stddev?.toFixed(2)} (×${p.uncertainty_multiplier?.toFixed(2)})`);
          console.log(`    └─ Opponent: ×${factors.opponent?.toFixed(2)} | Volatility: ×${factors.volatility?.toFixed(2)}`);
        });
      }
    }

    // Log missing data summary (returning starters vs penalized)
    if (missingDataPenalties.length > 0) {
      // Separate returning starters (neutral) from penalized players
      const returningStarters = missingDataPenalties.filter(p => p.isReturningStarter);
      const penalizedPlayers = missingDataPenalties.filter(p => !p.isReturningStarter);
      
      console.log('\n=== 📊 MISSING DATA SUMMARY ===');
      console.log(`${missingDataPenalties.length} players with missing snap/usage data`);
      console.log(`  • ${returningStarters.length} returning starters (proj ≥10 pts) → neutral scores`);
      console.log(`  • ${penalizedPlayers.length} low-projection players → penalized`);
      
      // Show returning starters (not penalized)
      if (returningStarters.length > 0) {
        console.log(`\n🔄 ${returningStarters.length} RETURNING STARTERS (missing data, NOT penalized):`);
        returningStarters
          .sort((a, b) => b.projection - a.projection)
          .slice(0, 8)
          .forEach(p => {
            const missing = [];
            if (p.missingSnap) missing.push('snap');
            if (p.missingVolatility) missing.push('volatility');
            console.log(`  ${p.player} (${p.position}, ${p.team}) proj: ${p.projection.toFixed(1)} pts | missing: ${missing.join(', ')} → neutral (0.50)`);
          });
        if (returningStarters.length > 8) {
          console.log(`  ... and ${returningStarters.length - 8} more returning starters`);
        }
      }
      
      // Show penalized players
      if (penalizedPlayers.length > 0) {
        const missingBoth = penalizedPlayers.filter(p => p.missingSnap && p.missingVolatility);
        const missingSnapOnly = penalizedPlayers.filter(p => p.missingSnap && !p.missingVolatility);
        const missingVolatilityOnly = penalizedPlayers.filter(p => !p.missingSnap && p.missingVolatility);
        
        if (missingBoth.length > 0) {
          console.log(`\n🚫 ${missingBoth.length} players missing BOTH (proj <10 pts, PENALIZED):`);
          missingBoth.slice(0, 5).forEach(p => {
            console.log(`  ${p.player} (${p.position}, ${p.team}) proj: ${p.projection.toFixed(1)} → snap: ${p.snapStability.toFixed(2)}, volatility: ${p.roleVolatility.toFixed(2)}`);
          });
          if (missingBoth.length > 5) {
            console.log(`  ... and ${missingBoth.length - 5} more`);
          }
        }
        
        if (missingSnapOnly.length > 0) {
          console.log(`\n⚠️ ${missingSnapOnly.length} players missing SNAP only (penalized):`);
          missingSnapOnly.slice(0, 3).forEach(p => {
            console.log(`  ${p.player} (${p.position}, ${p.team}) proj: ${p.projection.toFixed(1)} → snap: ${p.snapStability.toFixed(2)}`);
          });
        }
        
        if (missingVolatilityOnly.length > 0) {
          console.log(`\n⚠️ ${missingVolatilityOnly.length} players missing VOLATILITY only (penalized):`);
          missingVolatilityOnly.slice(0, 3).forEach(p => {
            console.log(`  ${p.player} (${p.position}, ${p.team}) proj: ${p.projection.toFixed(1)} → volatility: ${p.roleVolatility.toFixed(2)}`);
          });
        }
      }
    } else {
      console.log('\n=== ✅ SNAP DATA COVERAGE ===');
      console.log('All players have snap/usage data - no missing data issues.');
    }

    // Log trend analysis summary (NEW)
    const playersWithTrends = enrichedData.filter(p => p.trend_direction && p.trend_direction !== 'flat');
    const playersWithStreaks = enrichedData.filter(p => p.streak_type !== null);
    
    if (playersWithTrends.length > 0 || playersWithStreaks.length > 0) {
      console.log('\n=== 📈 WEEKLY TREND ANALYSIS ===');
      
      // Summary counts
      const trendingUp = enrichedData.filter(p => p.trend_direction === 'up');
      const trendingDown = enrichedData.filter(p => p.trend_direction === 'down');
      const hotStreaks = enrichedData.filter(p => p.streak_type === 'hot');
      const coldStreaks = enrichedData.filter(p => p.streak_type === 'cold');
      
      console.log(`Trends: ${trendingUp.length} up, ${trendingDown.length} down`);
      console.log(`Streaks: ${hotStreaks.length} hot (3+ games above avg), ${coldStreaks.length} cold (3+ games below avg)`);
      
      // Show top trending up players
      if (trendingUp.length > 0) {
        const topTrendingUp = trendingUp
          .sort((a, b) => (b.trend_strength || 0) - (a.trend_strength || 0))
          .slice(0, 5);
        console.log('\n🔥 Top Trending UP:');
        topTrendingUp.forEach(p => {
          const streak = p.streak_type === 'hot' ? ' 🔥' : '';
          console.log(`  ${p.player_name} (${p.position}): +${(p.trend_slope || 0).toFixed(1)} pts/wk, strength ${((p.trend_strength || 0) * 100).toFixed(0)}%${streak}`);
        });
      }
      
      // Show top trending down players
      if (trendingDown.length > 0) {
        const topTrendingDown = trendingDown
          .sort((a, b) => (a.trend_slope || 0) - (b.trend_slope || 0))
          .slice(0, 5);
        console.log('\n❄️ Top Trending DOWN:');
        topTrendingDown.forEach(p => {
          const streak = p.streak_type === 'cold' ? ' ❄️' : '';
          console.log(`  ${p.player_name} (${p.position}): ${(p.trend_slope || 0).toFixed(1)} pts/wk, strength ${((p.trend_strength || 0) * 100).toFixed(0)}%${streak}`);
        });
      }
      
      // Show players with hot streaks
      if (hotStreaks.length > 0) {
        const topHotStreaks = hotStreaks
          .filter(p => p.streak_count >= 3)
          .sort((a, b) => (b.streak_count || 0) - (a.streak_count || 0))
          .slice(0, 3);
        if (topHotStreaks.length > 0) {
          console.log('\n🔥 Hot Streaks (3+ games above avg):');
          topHotStreaks.forEach(p => {
            console.log(`  ${p.player_name} (${p.position}): ${p.streak_count} consecutive games above avg`);
          });
        }
      }
    }

    // Log snap trend analysis summary (NEW)
    const playersWithSnapTrends = enrichedData.filter(p => 
      p.snap_trend_direction && p.snap_trend_direction !== 'stable'
    );
    const playersWithSignificantSnapChanges = enrichedData.filter(p => p.has_significant_snap_change);
    
    if (playersWithSnapTrends.length > 0 || playersWithSignificantSnapChanges.length > 0) {
      console.log('\n=== 📊 SNAP COUNT TREND ANALYSIS ===');
      
      // Summary counts
      const snapIncreasing = enrichedData.filter(p => p.snap_trend_direction === 'increasing');
      const snapDecreasing = enrichedData.filter(p => p.snap_trend_direction === 'decreasing');
      const emerging = enrichedData.filter(p => p.recent_snap_change_direction === 'emerging');
      const declining = enrichedData.filter(p => p.recent_snap_change_direction === 'declining');
      const volatileSnaps = enrichedData.filter(p => p.is_snap_volatile);
      
      console.log(`Snap Trends: ${snapIncreasing.length} increasing, ${snapDecreasing.length} decreasing`);
      console.log(`Significant Changes (>20%): ${emerging.length} emerging, ${declining.length} declining`);
      console.log(`Volatile Snap Shares: ${volatileSnaps.length} players`);
      
      // Show emerging players (role expanding)
      if (emerging.length > 0) {
        const topEmerging = emerging
          .sort((a, b) => (b.recent_snap_change_amount || 0) - (a.recent_snap_change_amount || 0))
          .slice(0, 5);
        console.log('\n🚀 EMERGING PLAYERS (snap % up >20% vs season):');
        topEmerging.forEach(p => {
          console.log(`  ${p.player_name} (${p.position}): +${(p.recent_snap_change_amount || 0).toFixed(0)}% (recent: ~${(p.snap_pct_last_3 || 0).toFixed(0)}% vs season: ${(p.snap_pct_season || 0).toFixed(0)}%)`);
        });
      }
      
      // Show declining players (role shrinking) - IMPORTANT WARNING
      if (declining.length > 0) {
        const topDeclining = declining
          .sort((a, b) => (a.recent_snap_change_amount || 0) - (b.recent_snap_change_amount || 0))
          .slice(0, 5);
        console.log('\n⚠️ DECLINING PLAYERS (snap % down >20% vs season):');
        topDeclining.forEach(p => {
          console.log(`  ${p.player_name} (${p.position}): ${(p.recent_snap_change_amount || 0).toFixed(0)}% (recent: ~${(p.snap_pct_last_3 || 0).toFixed(0)}% vs season: ${(p.snap_pct_season || 0).toFixed(0)}%)`);
        });
      }
      
      // Show volatile players (unpredictable usage)
      if (volatileSnaps.length > 0) {
        const topVolatile = volatileSnaps
          .sort((a, b) => (b.snap_volatility || 0) - (a.snap_volatility || 0))
          .slice(0, 3);
        console.log('\n⚡ HIGH VOLATILITY SNAP SHARES (stddev >15%):');
        topVolatile.forEach(p => {
          console.log(`  ${p.player_name} (${p.position}): ±${(p.snap_volatility || 0).toFixed(1)}% volatility`);
        });
      }
    }

    return enrichedData;
  }

  /**
   * Enrich player with red zone data if available
   * @param {Object} player - Player data
   * @param {Object} redZoneData - Red zone data map by normalized name
   * @returns {Object} Player with red zone fields added
   */
  static _enrichWithRedZone(player, redZoneData) {
    if (!redZoneData || Object.keys(redZoneData).length === 0) {
      return player;
    }

    const playerName = (player.player_name || '').toLowerCase().trim();
    
    // Try exact match first
    let rzData = redZoneData[playerName];
    
    // If no match, try variations (with/without suffixes like Jr., Sr., III)
    if (!rzData) {
      const nameWithoutSuffix = playerName.replace(/\s+(jr\.?|sr\.?|iii?|iv|v)$/i, '').trim();
      rzData = redZoneData[nameWithoutSuffix];
    }
    
    if (!rzData) {
      return player;
    }

    // Add all red zone fields to player
    return {
      ...player,
      // Red zone stats
      rz_total_td: rzData.rz_total_td || 0,
      rz_td_per_game: rzData.rz_td_per_game || 0,
      rz_games: rzData.rz_games || 0,
      rz_fpts: rzData.rz_fpts || 0,
      rz_fpts_g: rzData.rz_fpts_g || 0,
      
      // Position-specific fields
      rz_targets: rzData.rz_targets || 0,
      rz_target_share: rzData.rz_target_share || 0,
      rz_rush_att: rzData.rz_rush_att || 0,
      rz_rush_share: rzData.rz_rush_share || 0,
      rz_rush_td: rzData.rz_rush_td || 0,
      rz_rec_td: rzData.rz_rec_td || 0,
      rz_touches: rzData.rz_touches || 0,
      rz_opportunities: rzData.rz_opportunities || 0,
      rz_opp_per_game: rzData.rz_opp_per_game || 0,
      
      // QB specific
      rz_pass_att: rzData.rz_pass_att || 0,
      rz_pass_td: rzData.rz_pass_td || 0,
      rz_int: rzData.rz_int || 0,
      
      // Flag for red zone data availability
      has_rz_data: true
    };
  }

  /**
   * Calculate red zone role stability boost
   * High RZ usage indicates valuable role = more stable
   * @param {Object} player - Player data with red zone fields
   * @returns {number} Role boost (0 to 0.05)
   */
  static _calculateRedZoneRoleBoost(player) {
    if (!player.has_rz_data) return 0;
    
    const position = player.position || '';
    let rzOppPerGame = 0;
    
    if (position === 'RB') {
      // RBs: touches per game in red zone
      rzOppPerGame = player.rz_opp_per_game || (player.rz_touches || 0) / (player.rz_games || 1);
    } else if (['WR', 'TE'].includes(position)) {
      // WRs/TEs: targets per game in red zone
      rzOppPerGame = player.rz_opp_per_game || (player.rz_targets || 0) / (player.rz_games || 1);
    } else if (position === 'QB') {
      // QBs: pass attempts per game in red zone
      rzOppPerGame = (player.rz_pass_att || 0) / (player.rz_games || 1);
    }
    
    // 3+ RZ opportunities per game = elite usage
    // Bonus: up to +0.05 (5%) to role stability score
    return Math.min(rzOppPerGame / 60, 0.05);
  }

  /**
   * Calculate snap stability score (consistency of snap %)
   * 
   * PENALTY: Returns 0.25 if snap data unavailable (penalized, not neutral)
   * Most players should have snap data - missing data is a red flag.
   * 
   * @param {Object} player - Player data
   * @param {Object} snapCounts - Snap count data
   * @returns {number} Snap stability score (0-1, higher is more stable)
   */
  static _calculateSnapStability(player, snapCounts) {
    return DataEnricher._calculateSnapStabilityWithFlag(player, snapCounts).stability;
  }

  /**
   * Calculate snap stability score with missing data flag
   * 
   * @param {Object} player - Player data
   * @param {Object} snapCounts - Snap count data
   * @returns {Object} { stability: number, missingData: boolean }
   */
  static _calculateSnapStabilityWithFlag(player, snapCounts) {
    const position = player.position || '';
    const isDefense = ['DEF', 'DST', 'D/ST'].includes(position);
    
    // Defenses don't have snap data - use neutral score, don't penalize
    if (isDefense) {
      return { stability: 0.60, missingData: false }; // Slightly above neutral for DEF
    }
    
    // Try to get snap data from player object first
    const seasonSnap = DataEnricher._parseSnapPct(player.snap_pct_season);
    const recentSnap = DataEnricher._parseSnapPct(player.snap_pct_last_3);

    // If we have both season and recent, calculate stability
    if (seasonSnap !== null && recentSnap !== null) {
      const diff = Math.abs(seasonSnap - recentSnap);
      // Lower diff = more stable = higher score
      // 0% diff = 1.0, 30%+ diff = 0.0
      return { stability: Math.max(0, 1 - (diff / 30)), missingData: false };
    }

    // Try to get from snap counts data
    if (snapCounts) {
      const playerName = (player.player_name || '').toLowerCase();
      const snapData = snapCounts[playerName];
      
      if (snapData && snapData.weekly_snaps && snapData.weekly_snaps.length >= 3) {
        const weeklyPcts = snapData.weekly_snaps;
        const mean = weeklyPcts.reduce((a, b) => a + b, 0) / weeklyPcts.length;
        const variance = weeklyPcts.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / weeklyPcts.length;
        const stdDev = Math.sqrt(variance);
        
        // Lower std dev = more stable = higher score
        // 0 std dev = 1.0, 20+ std dev = 0.0
        return { stability: Math.max(0, 1 - (stdDev / 20)), missingData: false };
      }
    }

    // If we have at least season snap %, use that as a proxy
    if (seasonSnap !== null) {
      // Higher snap % = likely more stable
      return { stability: Math.min(1, seasonSnap / 80), missingData: false };
    }

    // Check if this is a returning starter (high projection but missing snap data)
    // This protects players returning from injury who are clearly starters
    const projection = DataEnricher._parseFloat(player.projected_points) || 0;

    if (projection >= ROLE_CONFIG.returningStarterThreshold) {
      // Returning starter: use neutral value, don't penalize
      return { stability: 0.50, missingData: true };
    }

    // PENALTY: Low projection + missing snap data = penalized score (0.25)
    // Unknown low-usage players are risky for cash games
    return { stability: 0.25, missingData: true };
  }

  /**
   * Calculate role volatility (inconsistency in usage)
   * 
   * PENALTY: Returns 0.70 (high volatility) if data unavailable
   * Most players should have usage data - missing data indicates uncertainty.
   * 
   * @param {Object} player - Player data
   * @param {Object} weeklyData - Weekly performance data
   * @returns {number} Role volatility (0-1, lower is better/more consistent)
   */
  static _calculateRoleVolatility(player, weeklyData) {
    return DataEnricher._calculateRoleVolatilityWithFlag(player, weeklyData).volatility;
  }

  /**
   * Calculate role volatility with missing data flag
   * 
   * @param {Object} player - Player data
   * @param {Object} weeklyData - Weekly performance data
   * @returns {Object} { volatility: number, missingData: boolean }
   */
  static _calculateRoleVolatilityWithFlag(player, weeklyData) {
    const position = player.position || '';
    const isDefense = ['DEF', 'DST', 'D/ST'].includes(position);
    
    // Defenses are inherently volatile - use a fixed moderate-high volatility
    // Don't mark as missing data since this is expected for DEF
    if (isDefense) {
      return { volatility: 0.55, missingData: false }; // DEF is naturally volatile
    }
    
    // Check if we have weekly data for this player
    if (weeklyData) {
      const playerName = (player.player_name || '').toLowerCase();
      const playerWeekly = weeklyData[playerName];
      
      // Use last4Scores (the correct field name from WeeklyDataProcessor)
      if (playerWeekly && playerWeekly.last4Scores && playerWeekly.last4Scores.length >= 3) {
        const points = playerWeekly.last4Scores;
        const mean = points.reduce((a, b) => a + b, 0) / points.length;
        
        if (mean > 0) {
          const variance = points.reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / points.length;
          const cv = Math.sqrt(variance) / mean; // Coefficient of variation
          
          // CV of 0 = no volatility, CV of 1+ = high volatility
          return { volatility: Math.min(1, cv), missingData: false };
        }
      }
    }

    // Use last4 min/avg ratio as proxy
    const last4Min = DataEnricher._parseFloat(player.last_4_min);
    const last4Avg = DataEnricher._parseFloat(player.last_4_avg);
    
    if (last4Min !== null && last4Avg !== null && last4Avg > 0) {
      // Higher min/avg ratio = more consistent = lower volatility
      const consistency = last4Min / last4Avg;
      return { volatility: Math.max(0, 1 - consistency), missingData: false };
    }

    // Check snap percentage variance as proxy
    const seasonSnap = DataEnricher._parseSnapPct(player.snap_pct_season);
    const recentSnap = DataEnricher._parseSnapPct(player.snap_pct_last_3);
    
    if (seasonSnap !== null && recentSnap !== null) {
      const diff = Math.abs(seasonSnap - recentSnap);
      return { volatility: Math.min(1, diff / 30), missingData: false };
    }

    // Check if this is a returning starter (high projection but missing usage data)
    // This protects players returning from injury who are clearly starters
    const projection = DataEnricher._parseFloat(player.projected_points) || 0;

    if (projection >= ROLE_CONFIG.returningStarterThreshold) {
      // Returning starter: use neutral value, don't penalize
      return { volatility: 0.50, missingData: true };
    }

    // PENALTY: Low projection + missing data = assume high volatility (0.70)
    // Unknown low-usage players are risky for cash games
    return { volatility: 0.70, missingData: true };
  }

  /**
   * Extract trend metrics from weekly data for a player
   * @param {Object} player - Player data
   * @param {Object} weeklyData - Weekly performance data
   * @returns {Object} Trend metrics or null if unavailable
   */
  static _extractTrendMetrics(player, weeklyData) {
    if (!weeklyData) {
      return null;
    }
    
    const playerName = (player.player_name || '').toLowerCase();
    const playerWeekly = weeklyData[playerName];
    
    if (!playerWeekly) {
      return null;
    }
    
    return {
      trend_direction: playerWeekly.trend_direction || 'flat',
      trend_strength: playerWeekly.trend_strength || 0,
      trend_slope: playerWeekly.trend_slope || 0,
      streak_type: playerWeekly.streak_type || null,
      streak_count: playerWeekly.streak_count || 0,
      momentum: playerWeekly.momentum || 0,
      recent_avg: playerWeekly.recent_avg || null,
      early_avg: playerWeekly.early_avg || null
    };
  }

  /**
   * Calculate trend-adjusted role stability boost
   * Players on hot streaks or upward trends get a small boost to role stability
   * Players on cold streaks or downward trends get a small penalty
   * @param {Object} trendMetrics - Trend metrics from _extractTrendMetrics
   * @returns {number} Adjustment to role stability (-0.10 to +0.10)
   */
  static _calculateTrendBoost(trendMetrics) {
    if (!trendMetrics) {
      return 0;
    }
    
    let boost = 0;
    
    // Trend direction contributes ±5%
    if (trendMetrics.trend_direction === 'up') {
      boost += 0.05 * trendMetrics.trend_strength;
    } else if (trendMetrics.trend_direction === 'down') {
      boost -= 0.05 * trendMetrics.trend_strength;
    }
    
    // Streak contributes ±5%
    if (trendMetrics.streak_type === 'hot' && trendMetrics.streak_count >= 3) {
      boost += 0.05;
    } else if (trendMetrics.streak_type === 'cold' && trendMetrics.streak_count >= 3) {
      boost -= 0.05;
    }
    
    return Math.max(-0.10, Math.min(0.10, boost));
  }

  /**
   * Extract snap trend metrics from snap count data for a player
   * @param {Object} player - Player data
   * @param {Object} snapCounts - Snap count data map by normalized name
   * @returns {Object} Snap trend metrics or null if unavailable
   */
  static _extractSnapTrendMetrics(player, snapCounts) {
    if (!snapCounts) {
      return null;
    }
    
    const playerName = (player.player_name || '').toLowerCase();
    const snapData = snapCounts[playerName];
    
    if (!snapData) {
      return null;
    }
    
    return {
      snap_trend_direction: snapData.snap_trend_direction || 'stable',
      snap_trend_change: snapData.snap_trend_change || 0,
      snap_trend_strength: snapData.snap_trend_strength || 0,
      has_significant_change: snapData.has_significant_change || false,
      recent_change_amount: snapData.recent_change_amount || 0,
      recent_change_direction: snapData.recent_change_direction || null,
      snap_volatility: snapData.snap_volatility || 0,
      is_snap_volatile: snapData.is_snap_volatile || false,
      last_4_snap_pct: snapData.last_4_snap_pct || null,
      season_snap_pct: snapData.season_snap_pct || null
    };
  }

  /**
   * Calculate snap trend-adjusted role stability boost
   * Players with increasing snap trends get a boost (role expanding)
   * Players with decreasing snap trends or significant drops get a penalty (role shrinking)
   * @param {Object} snapTrendMetrics - Snap trend metrics from _extractSnapTrendMetrics
   * @returns {number} Adjustment to role stability (-0.15 to +0.10)
   */
  static _calculateSnapTrendBoost(snapTrendMetrics) {
    if (!snapTrendMetrics) {
      return 0;
    }
    
    let boost = 0;
    
    // Snap trend direction contributes ±5%
    if (snapTrendMetrics.snap_trend_direction === 'increasing') {
      boost += 0.05 * (snapTrendMetrics.snap_trend_strength || 1);
    } else if (snapTrendMetrics.snap_trend_direction === 'decreasing') {
      boost -= 0.05 * (snapTrendMetrics.snap_trend_strength || 1);
    }
    
    // Significant recent changes contribute ±10%
    if (snapTrendMetrics.has_significant_change) {
      if (snapTrendMetrics.recent_change_direction === 'emerging') {
        boost += 0.10; // Big positive: player's role is expanding significantly
      } else if (snapTrendMetrics.recent_change_direction === 'declining') {
        boost -= 0.10; // Big negative: player's role is shrinking significantly
      }
    }
    
    // Cap: slightly more penalty room for declining players
    return Math.max(-0.15, Math.min(0.10, boost));
  }

  /**
   * Calculate combined role stability score
   * Combines snap stability, role volatility (inverted), performance trend, and snap trend
   * 
   * @param {number} snapStability - Snap stability score (0-1, higher is better)
   * @param {number} roleVolatility - Role volatility (0-1, lower is better)
   * @param {number} trendBoost - Performance trend adjustment (-0.10 to +0.10)
   * @param {number} snapTrendBoost - Snap trend adjustment (-0.15 to +0.10)
   * @returns {number} Combined role stability score (0-1, higher is better)
   */
  static _calculateCombinedRoleStability(snapStability, roleVolatility, trendBoost, snapTrendBoost = 0) {
    // Weights: 45% snap stability, 30% consistency, 12.5% perf trend, 12.5% snap trend
    const consistencyScore = 1 - roleVolatility; // Invert: low volatility = high consistency
    
    const baseScore = (
      snapStability * 0.45 +
      consistencyScore * 0.30 +
      0.5 * 0.125 +  // Neutral base for performance trend component
      0.5 * 0.125    // Neutral base for snap trend component
    );
    
    // Apply both trend boosts (additive, capped to 0-1 range)
    const finalScore = baseScore + trendBoost + snapTrendBoost;
    
    return Math.max(0, Math.min(1, finalScore));
  }

  /**
   * Calculate target share (percentage of team targets)
   * 
   * Placeholder: Returns 0 if data unavailable
   */
  static _calculateTargetShare(player) {
    const targets = DataEnricher._parseFloat(player.targets_season);
    const gamesPlayed = parseInt(player.games_played) || 1;
    
    if (targets !== null && gamesPlayed > 0) {
      // Estimate team targets (~35-40 per game)
      const teamTargets = gamesPlayed * 37.5;
      return (targets / teamTargets) * 100;
    }
    
    return 0;
  }

  /**
   * Calculate touch share (percentage of team touches for RBs)
   * 
   * Placeholder: Returns 0 if data unavailable
   */
  static _calculateTouchShare(player) {
    const rushAtt = DataEnricher._parseFloat(player.rush_att_season) || 0;
    const receptions = DataEnricher._parseFloat(player.receptions_season) || 0;
    const touches = rushAtt + receptions;
    
    if (touches === 0) return 0;
    
    const gamesPlayed = parseInt(player.games_played) || 1;
    // Estimate team touches (~50 per game: 25 rushes + 25 receptions)
    const teamTouches = gamesPlayed * 50;
    
    return (touches / teamTouches) * 100;
  }

  /**
   * Estimate low projection (pessimistic scenario)
   * Uses 1 standard deviation below mean, with uncertainty adjustments
   */
  static _estimateProjectionLow(player, uncertaintyResult = null) {
    const projection = DataEnricher._parseFloat(player.projected_points) || 
                       DataEnricher._parseFloat(player.yahoo_projection) || 0;
    
    if (projection <= 0) return 0;
    
    // Use pre-calculated uncertainty or calculate it
    const { adjustedStdDev } = uncertaintyResult || DataEnricher._calculateAdjustedUncertainty(player);
    const stdDev = projection * adjustedStdDev;
    
    return Math.max(0, projection - stdDev);
  }

  /**
   * Estimate high projection (optimistic scenario)
   * Uses 1 standard deviation above mean, with uncertainty adjustments
   */
  static _estimateProjectionHigh(player, uncertaintyResult = null) {
    const projection = DataEnricher._parseFloat(player.projected_points) || 
                       DataEnricher._parseFloat(player.yahoo_projection) || 0;
    
    if (projection <= 0) return 0;
    
    // Use pre-calculated uncertainty or calculate it
    const { adjustedStdDev } = uncertaintyResult || DataEnricher._calculateAdjustedUncertainty(player);
    const stdDev = projection * adjustedStdDev;
    
    return projection + stdDev;
  }

  /**
   * Estimate projection floor (5th percentile / bad game scenario)
   * Blends statistical estimate with historical minimum, with uncertainty adjustments
   */
  static _estimateProjectionFloor(player, uncertaintyResult = null) {
    const projection = DataEnricher._parseFloat(player.projected_points) || 
                       DataEnricher._parseFloat(player.yahoo_projection) || 0;
    
    if (projection <= 0) return 0;

    const config = CASH_GAME_CONFIG.projectionUncertainty;
    
    // Use pre-calculated uncertainty or calculate it
    const { adjustedStdDev } = uncertaintyResult || DataEnricher._calculateAdjustedUncertainty(player);
    const stdDev = projection * adjustedStdDev;
    
    // Statistical floor (5th percentile)
    const statisticalFloor = Math.max(0, projection - (config.zScoreForFloor * stdDev));

    // Historical floor
    const histMin = DataEnricher._parseFloat(player.last_4_min);
    
    if (histMin !== null && histMin > 0 && histMin < projection * 2) {
      // Blend statistical and historical (weight historical more for floor)
      return statisticalFloor * 0.4 + histMin * 0.6;
    }

    return statisticalFloor;
  }

  // ============================================================================
  // GAME SCRIPT ADJUSTMENTS
  // 
  // Adjusts floor multipliers based on Vegas data (spread, team_total).
  // Projections are NOT adjusted - Fantasy Pros already incorporates Vegas.
  // The logic: favorable game script reduces variance → higher floor.
  // 
  // KEY: Uses TEAM_TOTAL (not game_total) for skill positions.
  //      Uses OPPONENT_TOTAL for defenses.
  // ============================================================================

  /**
   * Calculate game script adjustment to floor multiplier
   * Returns a multiplier boost (e.g., 0.05 means add 5% to floor multiplier)
   * 
   * @param {Object} player - Player data with position, spread, team_total, game_total
   * @returns {Object} { boost: number, reasons: string[] }
   */
  static _calculateGameScriptFloorBoost(player) {
    const config = CASH_GAME_CONFIG.gameScript;
    if (!config) return { boost: 0, reasons: [] };

    const position = player.position || '';
    const spread = DataEnricher._parseFloat(player.spread) || 0;
    const teamTotal = DataEnricher._parseFloat(player.team_total) || 22.5;
    const gameTotal = DataEnricher._parseFloat(player.game_total) || 45;
    
    // Calculate opponent's implied total for DEF scoring
    const opponentTotal = gameTotal - teamTotal;
    
    // Check if this is a defense position
    const isDefense = ['DEF', 'DST', 'D/ST'].includes(position);
    
    let totalBoost = 0;
    const reasons = [];

    // 1. RB Favored Boost: RBs on favorites have safer game script (running out clock)
    if (config.rbFavoredBoost?.enabled && position === 'RB') {
      if (spread > config.rbFavoredBoost.spreadThreshold) {
        const spreadEffect = Math.min(spread, config.rbFavoredBoost.maxSpread) - config.rbFavoredBoost.spreadThreshold;
        const maxEffect = config.rbFavoredBoost.maxSpread - config.rbFavoredBoost.spreadThreshold;
        const boost = (spreadEffect / maxEffect) * config.rbFavoredBoost.floorMultiplierBoost;
        totalBoost += boost;
        reasons.push(`RB favored +${(boost * 100).toFixed(1)}% (spread ${spread > 0 ? '+' : ''}${spread})`);
      }
    }

    // 2. Passing Underdog Boost: Pass catchers on underdogs have more volume (playing from behind)
    if (config.passingUnderdogBoost?.enabled && config.passingUnderdogBoost.positions.includes(position)) {
      if (spread < config.passingUnderdogBoost.spreadThreshold) {
        const spreadEffect = Math.min(Math.abs(spread), Math.abs(config.passingUnderdogBoost.maxSpread)) - Math.abs(config.passingUnderdogBoost.spreadThreshold);
        const maxEffect = Math.abs(config.passingUnderdogBoost.maxSpread) - Math.abs(config.passingUnderdogBoost.spreadThreshold);
        const boost = (spreadEffect / maxEffect) * config.passingUnderdogBoost.floorMultiplierBoost;
        totalBoost += boost;
        reasons.push(`${position} underdog +${(boost * 100).toFixed(1)}% (spread ${spread})`);
      }
    }

    // 3. Team Total Boost for SKILL POSITIONS (uses team_total, not game_total)
    if (config.teamTotalBoost?.enabled && !isDefense && config.teamTotalBoost.positions.includes(position)) {
      const baseline = config.teamTotalBoost.baseline;
      if (teamTotal !== baseline) {
        const diff = teamTotal - baseline;
        let boost = 0;
        
        if (diff > 0) {
          // High team total: positive boost
          const maxDiff = config.teamTotalBoost.maxTotal - baseline;
          boost = (Math.min(diff, maxDiff) / maxDiff) * config.teamTotalBoost.floorMultiplierBoost;
        } else {
          // Low team total: negative boost (penalty)
          const maxDiff = baseline - config.teamTotalBoost.minTotal;
          boost = (Math.max(diff, -maxDiff) / maxDiff) * config.teamTotalBoost.floorMultiplierBoost;
        }
        
        if (Math.abs(boost) > 0.005) { // Only log if significant
          totalBoost += boost;
          reasons.push(`Team total ${boost >= 0 ? '+' : ''}${(boost * 100).toFixed(1)}% (implied ${teamTotal.toFixed(1)})`);
        }
      }
    }

    // 4. Defense Opponent Total Boost (lower opponent total = better for DEF)
    if (config.defenseOpponentBoost?.enabled && isDefense) {
      const baseline = config.defenseOpponentBoost.baseline;
      const diff = baseline - opponentTotal; // Note: reversed! Lower opponent = positive boost
      let boost = 0;
      
      if (diff > 0) {
        // Low opponent total: positive boost (good matchup)
        const maxDiff = baseline - config.defenseOpponentBoost.lowOpponentTotal;
        boost = (Math.min(diff, maxDiff) / maxDiff) * config.defenseOpponentBoost.floorMultiplierBoost;
        if (boost > 0.005) {
          reasons.push(`DEF vs weak offense +${(boost * 100).toFixed(1)}% (opp implied ${opponentTotal.toFixed(1)})`);
        }
      } else {
        // High opponent total: negative boost (bad matchup)
        const maxDiff = config.defenseOpponentBoost.highOpponentTotal - baseline;
        boost = (Math.max(diff, -maxDiff) / maxDiff) * config.defenseOpponentBoost.floorMultiplierBoost;
        if (boost < -0.005) {
          reasons.push(`DEF vs strong offense ${(boost * 100).toFixed(1)}% (opp implied ${opponentTotal.toFixed(1)})`);
        }
      }
      
      if (Math.abs(boost) > 0.005) {
        totalBoost += boost;
      }
    }

    return { boost: totalBoost, reasons };
  }

  // ============================================================================
  // GAME ENVIRONMENT SCORE
  // 
  // Composite score (0-100) combining team total, game script, and matchup.
  // Higher = better situation for this player this week.
  // ============================================================================

  /**
   * Calculate game environment score (0-100)
   * Combines team total, spread/game script, and matchup quality
   * 
   * @param {Object} player - Player data
   * @returns {Object} { score: number, factors: object, tier: string }
   */
  static calculateGameEnvironmentScore(player) {
    const config = CASH_GAME_CONFIG.gameEnvironment;
    if (!config?.enabled) {
      return { score: 50, factors: {}, tier: 'neutral' };
    }

    const position = player.position || '';
    const teamTotal = DataEnricher._parseFloat(player.team_total) || 22.5;
    const gameTotal = DataEnricher._parseFloat(player.game_total) || 45;
    const spread = DataEnricher._parseFloat(player.spread) || 0;
    const matchupRank = DataEnricher._parseFloat(player.opp_rank_vs_pos) || 16.5;
    
    const isDefense = ['DEF', 'DST', 'D/ST'].includes(position);
    const opponentTotal = gameTotal - teamTotal;
    
    const weights = config.weights;

    // 1. Team Total Factor (0-1)
    // For skill positions: higher team total = better
    // For defense: lower opponent total = better
    let teamTotalFactor;
    if (isDefense) {
      // Defense: invert - lower opponent total is better
      const range = config.teamTotalRange;
      teamTotalFactor = 1 - ((opponentTotal - range.min) / (range.max - range.min));
    } else {
      // Skill positions: higher is better
      const range = config.teamTotalRange;
      teamTotalFactor = (teamTotal - range.min) / (range.max - range.min);
    }
    teamTotalFactor = Math.max(0, Math.min(1, teamTotalFactor));

    // 2. Game Script Factor (0-1) - Position-specific
    let gameScriptFactor;
    if (position === 'RB') {
      // RBs prefer being on favorites (positive spread)
      gameScriptFactor = (spread - config.spreadRange.min) / (config.spreadRange.max - config.spreadRange.min);
    } else if (['QB', 'WR', 'TE'].includes(position)) {
      // Passing game is more neutral, slight boost for underdogs (more passing volume)
      // Centered at 0.5, with slight tilt toward negative spreads
      gameScriptFactor = 0.5 - (spread / 40); // -10 spread → 0.75, +10 spread → 0.25
    } else if (isDefense) {
      // Defense prefers being on favorites (less pressure, opponent may abandon run)
      gameScriptFactor = (spread - config.spreadRange.min) / (config.spreadRange.max - config.spreadRange.min);
    } else {
      gameScriptFactor = 0.5; // Neutral for unknown positions
    }
    gameScriptFactor = Math.max(0, Math.min(1, gameScriptFactor));

    // 3. Matchup Factor (0-1)
    // Rank 1 = best matchup = 1.0, Rank 32 = worst = 0.0
    let matchupFactor;
    if (isDefense) {
      // For defense, low opponent rank means weak offense = good matchup
      matchupFactor = (32 - matchupRank) / 31;
    } else {
      matchupFactor = (32 - matchupRank) / 31;
    }
    matchupFactor = Math.max(0, Math.min(1, matchupFactor));

    // Calculate weighted composite score (0-100)
    const score = (
      (teamTotalFactor * weights.teamTotal) +
      (gameScriptFactor * weights.gameScript) +
      (matchupFactor * weights.matchup)
    ) * 100;

    // Determine tier based on thresholds
    let tier;
    if (score >= config.thresholds.elite) tier = 'elite';
    else if (score >= config.thresholds.good) tier = 'good';
    else if (score >= config.thresholds.neutral) tier = 'neutral';
    else tier = 'poor';

    return {
      score: Math.round(score * 10) / 10, // Round to 1 decimal
      factors: {
        teamTotal: Math.round(teamTotalFactor * 100),
        gameScript: Math.round(gameScriptFactor * 100),
        matchup: Math.round(matchupFactor * 100)
      },
      tier,
      // Include raw values for debugging
      rawValues: {
        teamTotal: isDefense ? opponentTotal : teamTotal,
        spread,
        matchupRank
      }
    };
  }

  /**
   * Get adjusted floor multiplier for a player based on game script
   * 
   * @param {Object} player - Player data
   * @returns {Object} { multiplier: number, baseMultiplier: number, boost: number, reasons: string[] }
   */
  static getAdjustedFloorMultiplier(player) {
    const baseMultiplier = getFloorMultiplier(player.position);
    const { boost, reasons } = DataEnricher._calculateGameScriptFloorBoost(player);
    
    // Apply boost to the base multiplier
    // E.g., base 0.65 + boost 0.05 = 0.70 effective multiplier
    const adjustedMultiplier = Math.min(0.85, baseMultiplier + boost); // Cap at 85%
    
    return {
      multiplier: adjustedMultiplier,
      baseMultiplier,
      boost,
      reasons
    };
  }

  /**
   * Calculate floor points with game script and red zone adjustments
   * 
   * @param {Object} player - Player data with projected_points and optional red zone data
   * @returns {Object} { floorPoints, multiplierInfo }
   */
  static calculateAdjustedFloorPoints(player) {
    const projection = DataEnricher._parseFloat(player.projected_points) || 
                       DataEnricher._parseFloat(player.yahoo_projection) || 0;
    
    if (projection <= 0) {
      return { floorPoints: 0, multiplierInfo: null };
    }

    const multiplierInfo = DataEnricher.getAdjustedFloorMultiplier(player);
    let projectionBasedFloor = projection * multiplierInfo.multiplier;
    
    // Apply red zone floor boost if data available
    const rzBoost = DataEnricher._calculateRedZoneFloorBoost(player);
    if (rzBoost > 0) {
      projectionBasedFloor *= (1 + rzBoost);
      multiplierInfo.boost += rzBoost;
      multiplierInfo.multiplier = Math.min(0.85, multiplierInfo.multiplier * (1 + rzBoost));
      multiplierInfo.reasons.push(`RZ usage +${(rzBoost * 100).toFixed(1)}% (${player.rz_td_per_game?.toFixed(2) || 0} TD/G)`);
    }
    
    // Blend with historical data if available (same logic as before)
    const histMin = DataEnricher._parseFloat(player.last_4_min);
    const blendConfig = CASH_GAME_CONFIG.floor.blend;
    
    let floorPoints;
    if (histMin !== null && histMin > 0 && histMin < projection * 2) {
      // Blend: 70% projection-based, 30% historical
      floorPoints = projectionBasedFloor * blendConfig.projectionWeight + 
                    histMin * blendConfig.historicalWeight;
    } else {
      floorPoints = projectionBasedFloor;
    }

    return { floorPoints, multiplierInfo };
  }

  /**
   * Calculate red zone floor boost
   * Players with high RZ share have more TD opportunities = higher floor
   * 
   * @param {Object} player - Player data with red zone fields
   * @returns {number} Floor boost multiplier (0 to 0.05)
   */
  static _calculateRedZoneFloorBoost(player) {
    if (!player.has_rz_data) return 0;
    
    const position = player.position || '';
    let rzShare = 0;
    
    // Get relevant share based on position
    if (position === 'RB') {
      rzShare = player.rz_rush_share || 0;
    } else if (['WR', 'TE'].includes(position)) {
      rzShare = player.rz_target_share || 0;
    } else if (position === 'QB') {
      // QBs: Use TD per game as proxy (no share metric)
      const tdPerGame = player.rz_td_per_game || 0;
      // 2+ RZ TD/game = max boost
      return Math.min(tdPerGame / 40, 0.05);
    }
    
    // Floor boost: up to +5% for elite RZ usage (>50% share)
    // Scaled: 50%+ share = +5%, 25% share = +2.5%, etc.
    const floorBoost = Math.min(rzShare * 0.10, 0.05);
    
    // Additional boost for proven TD scorers (>0.5 TD/game in RZ)
    const tdBoost = (player.rz_td_per_game || 0) > 0.5 ? 0.02 : 0;
    
    return floorBoost + tdBoost;
  }

  // ============================================================================
  // UNCERTAINTY ADJUSTMENTS
  // 
  // Dynamically adjusts projection uncertainty (stdDev) based on:
  // - Opponent matchup difficulty (tough matchups = more variance)
  // - Role volatility (inconsistent usage = more variance)
  // 
  // NOTE: Game total is intentionally NOT included to avoid overlap with
  // team_total adjustments already applied to floor_points.
  // ============================================================================

  /**
   * Calculate adjusted uncertainty (stdDev) for a player
   * Returns both the adjusted stdDev and the factors that contributed
   * 
   * @param {Object} player - Player data with position, opp_rank_vs_pos, role_volatility
   * @returns {Object} { adjustedStdDev, baseStdDev, multiplier, factors }
   */
  static _calculateAdjustedUncertainty(player) {
    const config = CASH_GAME_CONFIG.uncertaintyAdjustments;
    const baseStdDev = getProjectionUncertainty(player.position);
    
    // If adjustments disabled, return base values
    if (!config?.enabled) {
      return {
        adjustedStdDev: baseStdDev,
        baseStdDev,
        multiplier: 1.0,
        factors: { opponent: 1.0, volatility: 1.0 }
      };
    }
    
    let multiplier = 1.0;
    const factors = { opponent: 1.0, volatility: 1.0 };
    
    // 1. Opponent matchup adjustment
    if (config.opponentMatchup?.enabled) {
      const oppRank = DataEnricher._parseFloat(player.opp_rank_vs_pos) || 16.5;
      
      if (oppRank <= config.opponentMatchup.toughMatchupThreshold) {
        // Top-N defense = tougher matchup = more variance
        factors.opponent = config.opponentMatchup.toughMatchupMultiplier;
      } else if (oppRank >= config.opponentMatchup.easyMatchupThreshold) {
        // Bottom-N defense = easier matchup = less variance
        factors.opponent = config.opponentMatchup.easyMatchupMultiplier;
      }
      multiplier *= factors.opponent;
    }
    
    // 2. Role volatility adjustment
    if (config.roleVolatility?.enabled) {
      // Use pre-calculated role_volatility if available, otherwise calculate it
      const volatility = DataEnricher._parseFloat(player.role_volatility) ?? 0.5;
      
      // Scale: volatility 0 = no boost, volatility 1.0 = maxBoost
      factors.volatility = 1 + (volatility * config.roleVolatility.maxBoost);
      multiplier *= factors.volatility;
    }
    
    return {
      adjustedStdDev: baseStdDev * multiplier,
      baseStdDev,
      multiplier,
      factors
    };
  }

  // ============================================================================
  // PARSING HELPERS
  // ============================================================================

  static _parseFloat(value) {
    if (value === null || value === undefined || value === '') return null;
    const parsed = parseFloat(value);
    return isNaN(parsed) ? null : parsed;
  }

  static _parseSnapPct(snapPct) {
    if (snapPct === null || snapPct === undefined || snapPct === '') {
      return null;
    }
    const parsed = parseFloat(snapPct);
    if (isNaN(parsed)) return null;
    // Normalize to 0-100 scale
    return parsed > 1 ? parsed : parsed * 100;
  }
}

export default DataEnricher;


