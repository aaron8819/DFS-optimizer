/**
 * CashPlayer - Enhanced Player Model for Cash Game Optimization
 * 
 * This is the canonical player model for cash-game optimization.
 * It includes uncertainty modeling, role stability metrics, and derived scoring.
 */

import { 
  CASH_GAME_CONFIG, 
  getFloorMultiplier, 
  determineTier,
  getProjectionUncertainty,
  isDefensePosition 
} from '../config/CashGameConfig.js';

export class CashPlayer {
  /**
   * Create a CashPlayer from raw merged data
   * @param {Object} rawPlayer - Raw player data from data merger
   */
  constructor(rawPlayer) {
    // ========================================================================
    // IDENTITY
    // ========================================================================
    this.playerId = `${rawPlayer.player_name || 'Unknown'}_${rawPlayer.team || 'UNK'}`;
    this.playerName = rawPlayer.player_name || '';
    this.position = rawPlayer.position || '';
    this.team = rawPlayer.team || '';
    this.opponent = rawPlayer.opponent || '';
    this.salary = parseFloat(rawPlayer.salary) || 0;

    // ========================================================================
    // PROJECTIONS (with uncertainty)
    // ========================================================================
    this.projection = this._parseProjection(rawPlayer);
    this.projectionLow = this._calculateProjectionLow(rawPlayer);
    this.projectionHigh = this._calculateProjectionHigh(rawPlayer);
    this.projectionFloor = this._calculateProjectionFloor(rawPlayer);

    // ========================================================================
    // ROLE STABILITY METRICS
    // ========================================================================
    this.snapPct = this._parseSnapPct(rawPlayer.snap_pct_season);
    this.snapPctRecent = this._parseSnapPct(rawPlayer.snap_pct_last_3);
    this.targetShare = this._calculateTargetShare(rawPlayer);
    this.touchShare = this._calculateTouchShare(rawPlayer);
    this.roleVolatility = this._calculateRoleVolatility(rawPlayer);
    this.roleStabilityScore = this._calculateRoleStabilityScore();

    // ========================================================================
    // DERIVED SCORING METRICS (calculated after construction)
    // ========================================================================
    this.value = 0;
    this.floorValue = 0;
    this.floorPoints = 0;
    this.cashScore = 0;
    this.cashTier = 'FADE';

    // ========================================================================
    // METADATA
    // ========================================================================
    this.isActive = !rawPlayer.is_injured;
    this.injuryStatus = rawPlayer.injury_status || null;
    this.matchupRank = this._parseMatchupRank(rawPlayer.opp_rank_vs_pos);
    this.gameTotal = parseFloat(rawPlayer.game_total) || 45;
    this.teamTotal = parseFloat(rawPlayer.team_total) || 22.5;
    this.spread = parseFloat(rawPlayer.spread) || 0;

    // ========================================================================
    // HISTORICAL DATA
    // ========================================================================
    this.last4Min = this._parseFloat(rawPlayer.last_4_min);
    this.last4Avg = this._parseFloat(rawPlayer.last_4_avg);
    this.seasonFantPt = this._parseFloat(rawPlayer.season_fant_pt);
    this.gamesPlayed = parseInt(rawPlayer.games_played) || 0;

    // ========================================================================
    // RAW DATA REFERENCE (for debugging)
    // ========================================================================
    this._raw = rawPlayer;
  }

  // ==========================================================================
  // PARSING HELPERS
  // ==========================================================================

  _parseFloat(value) {
    if (value === null || value === undefined || value === '') return null;
    const parsed = parseFloat(value);
    return isNaN(parsed) ? null : parsed;
  }

  _parseProjection(rawPlayer) {
    const proj = rawPlayer.projected_points || rawPlayer.yahoo_projection || 0;
    return parseFloat(proj) || 0;
  }

  _parseSnapPct(snapPct) {
    if (snapPct === null || snapPct === undefined || snapPct === '') {
      return null; // Placeholder: data unavailable
    }
    const parsed = parseFloat(snapPct);
    if (isNaN(parsed)) return null;
    // Normalize to 0-100 scale
    return parsed > 1 ? parsed : parsed * 100;
  }

  _parseMatchupRank(rank) {
    if (rank === null || rank === undefined || rank === '') {
      return 16.5; // Default to neutral (middle of 1-32)
    }
    const parsed = parseFloat(rank);
    return isNaN(parsed) ? 16.5 : Math.max(1, Math.min(32, parsed));
  }

  // ==========================================================================
  // PROJECTION UNCERTAINTY CALCULATIONS
  // ==========================================================================

  /**
   * Calculate low-end projection (pessimistic scenario)
   * Uses 1 standard deviation below mean
   */
  _calculateProjectionLow(rawPlayer) {
    const proj = this._parseProjection(rawPlayer);
    if (proj <= 0) return 0;
    
    const stdDevPct = getProjectionUncertainty(this.position);
    const stdDev = proj * stdDevPct;
    return Math.max(0, proj - stdDev);
  }

  /**
   * Calculate high-end projection (optimistic scenario)
   * Uses 1 standard deviation above mean
   */
  _calculateProjectionHigh(rawPlayer) {
    const proj = this._parseProjection(rawPlayer);
    if (proj <= 0) return 0;
    
    const stdDevPct = getProjectionUncertainty(this.position);
    const stdDev = proj * stdDevPct;
    return proj + stdDev;
  }

  /**
   * Calculate projection floor (5th percentile)
   * This is the "true floor" - what we'd expect in a bad game
   */
  _calculateProjectionFloor(rawPlayer) {
    const proj = this._parseProjection(rawPlayer);
    if (proj <= 0) return 0;

    const config = CASH_GAME_CONFIG.projectionUncertainty;
    const stdDevPct = getProjectionUncertainty(this.position);
    const stdDev = proj * stdDevPct;
    
    // 5th percentile = mean - 1.645 * stdDev
    const statisticalFloor = Math.max(0, proj - (config.zScoreForFloor * stdDev));

    // Also consider historical floor if available
    const histMin = this._parseFloat(rawPlayer.last_4_min);
    if (histMin !== null && histMin > 0 && histMin < proj * 2) {
      // Blend statistical and historical (weight historical more)
      return statisticalFloor * 0.4 + histMin * 0.6;
    }

    return statisticalFloor;
  }

  // ==========================================================================
  // ROLE STABILITY CALCULATIONS
  // 
  // NOTE: These calculations use placeholder values when data is unavailable.
  // See CASH_GAME_CONFIG.roleStability for documentation on placeholders.
  // ==========================================================================

  /**
   * Calculate target share (receiving-focused metric)
   * Placeholder: Returns 0 if data unavailable
   */
  _calculateTargetShare(rawPlayer) {
    // Target share requires team-level target data which may not be available
    const targets = this._parseFloat(rawPlayer.targets_season);
    const teamTargets = this._parseFloat(rawPlayer.team_targets_season);
    
    if (targets !== null && teamTargets !== null && teamTargets > 0) {
      return (targets / teamTargets) * 100;
    }
    
    // Placeholder: use targets per game as proxy if available
    const gamesPlayed = parseInt(rawPlayer.games_played) || 1;
    if (targets !== null && gamesPlayed > 0) {
      // Estimate based on typical team targets (~35-40 per game)
      return (targets / (gamesPlayed * 37.5)) * 100;
    }
    
    return 0; // Data unavailable
  }

  /**
   * Calculate touch share (RB-focused metric: rushes + receptions)
   * Placeholder: Returns 0 if data unavailable
   */
  _calculateTouchShare(rawPlayer) {
    const rushAtt = this._parseFloat(rawPlayer.rush_att_season) || 0;
    const receptions = this._parseFloat(rawPlayer.receptions_season) || 0;
    const touches = rushAtt + receptions;
    
    if (touches === 0) return 0;
    
    // Estimate team touches (typical ~25 rushes + 25 receptions per game)
    const gamesPlayed = parseInt(rawPlayer.games_played) || 1;
    const estimatedTeamTouches = gamesPlayed * 50;
    
    return (touches / estimatedTeamTouches) * 100;
  }

  /**
   * Calculate role volatility (consistency of usage)
   * Lower is better (more consistent)
   * 
   * Placeholder: Returns 0.5 (medium volatility) if data unavailable
   */
  _calculateRoleVolatility(rawPlayer) {
    const snapSeason = this.snapPct;
    const snapRecent = this._parseSnapPct(rawPlayer.snap_pct_last_3);
    
    // If we have both season and recent snap data, calculate variance
    if (snapSeason !== null && snapRecent !== null) {
      const diff = Math.abs(snapSeason - snapRecent);
      // Normalize to 0-1 scale (0 = no volatility, 1 = max volatility)
      return Math.min(1, diff / 30); // 30% swing = max volatility
    }
    
    // Placeholder: check if player has consistent production
    const last4Min = this._parseFloat(rawPlayer.last_4_min);
    const last4Avg = this._parseFloat(rawPlayer.last_4_avg);
    
    if (last4Min !== null && last4Avg !== null && last4Avg > 0) {
      // Higher min/avg ratio = more consistent = less volatile
      const consistency = last4Min / last4Avg;
      return Math.max(0, Math.min(1, 1 - consistency));
    }
    
    return 0.5; // Default to medium volatility (placeholder)
  }

  /**
   * Calculate overall role stability score (0-1, higher is better)
   */
  _calculateRoleStabilityScore() {
    const config = CASH_GAME_CONFIG.roleStability;
    
    // Start with snap percentage factor
    let snapFactor = 0.5; // Default (placeholder)
    if (this.snapPct !== null) {
      // Scale from minSnapPctForCash to optimalSnapPct
      const normalized = (this.snapPct - config.minSnapPctForCash) / 
                        (config.optimalSnapPct - config.minSnapPctForCash);
      snapFactor = Math.max(0, Math.min(1, normalized));
    }
    
    // Weight recent snaps more heavily
    let recentSnapFactor = snapFactor;
    if (this.snapPctRecent !== null) {
      const normalized = (this.snapPctRecent - config.minSnapPctForCash) / 
                        (config.optimalSnapPct - config.minSnapPctForCash);
      recentSnapFactor = Math.max(0, Math.min(1, normalized));
    }
    
    // Combine season and recent (weight recent more)
    const combinedSnapFactor = snapFactor * config.seasonWeeksWeight + 
                               recentSnapFactor * config.recentWeeksWeight;
    
    // Apply volatility penalty
    const volatilityAdjustment = 1 - (this.roleVolatility * config.volatilityPenalty);
    
    // Final score (0-1)
    return Math.max(0, Math.min(1, combinedSnapFactor * volatilityAdjustment));
  }

  // ==========================================================================
  // SCORING CALCULATIONS (called after construction by PlayerFactory)
  // ==========================================================================

  /**
   * Calculate floor points using the standard floor calculation method
   * Now includes game script adjustments based on Vegas data
   */
  calculateFloorPoints() {
    const config = CASH_GAME_CONFIG.floor;
    
    // If projection is very low, player likely not starting
    if (this.projection < config.nonStarterThreshold) {
      const multiplier = getFloorMultiplier(this.position);
      this.floorPoints = this.projection * multiplier;
      return this.floorPoints;
    }
    
    // Get adjusted floor multiplier with game script boost
    const { multiplier, boost, reasons } = this._getAdjustedFloorMultiplier();
    const projectionBasedFloor = this.projection * multiplier;
    
    // Store game script info for debugging/display
    this.floorMultiplierBoost = boost;
    this.gameScriptReasons = reasons;
    
    // Historical floor (if available and not outdated)
    if (this.last4Min !== null && 
        this.last4Min > 0 && 
        this.last4Min < this.projection * config.outdatedThreshold) {
      // Blend: 70% projection, 30% historical
      this.floorPoints = projectionBasedFloor * config.blend.projectionWeight + 
                         this.last4Min * config.blend.historicalWeight;
    } else {
      this.floorPoints = projectionBasedFloor;
    }
    
    return this.floorPoints;
  }

  /**
   * Calculate game script adjusted floor multiplier
   * Uses team_total for skill positions, opponent_total for DEF
   * @returns {Object} { multiplier, boost, reasons }
   */
  _getAdjustedFloorMultiplier() {
    const baseMultiplier = getFloorMultiplier(this.position);
    const gameScriptConfig = CASH_GAME_CONFIG.gameScript;
    
    // If game script config not available, use base multiplier
    if (!gameScriptConfig) {
      return { multiplier: baseMultiplier, boost: 0, reasons: [] };
    }

    // Calculate opponent's implied total for DEF scoring
    const opponentTotal = this.gameTotal - this.teamTotal;
    
    let boost = 0;
    const reasons = [];

    // 1. RB Favored Boost
    if (gameScriptConfig.rbFavoredBoost?.enabled && this.position === 'RB') {
      if (this.spread > gameScriptConfig.rbFavoredBoost.spreadThreshold) {
        const spreadEffect = Math.min(this.spread, gameScriptConfig.rbFavoredBoost.maxSpread) - gameScriptConfig.rbFavoredBoost.spreadThreshold;
        const maxEffect = gameScriptConfig.rbFavoredBoost.maxSpread - gameScriptConfig.rbFavoredBoost.spreadThreshold;
        const posBoost = (spreadEffect / maxEffect) * gameScriptConfig.rbFavoredBoost.floorMultiplierBoost;
        boost += posBoost;
        reasons.push(`RB favored +${(posBoost * 100).toFixed(1)}% (spread +${this.spread})`);
      }
    }

    // 2. Passing Underdog Boost
    if (gameScriptConfig.passingUnderdogBoost?.enabled && 
        gameScriptConfig.passingUnderdogBoost.positions.includes(this.position)) {
      if (this.spread < gameScriptConfig.passingUnderdogBoost.spreadThreshold) {
        const spreadEffect = Math.min(Math.abs(this.spread), Math.abs(gameScriptConfig.passingUnderdogBoost.maxSpread)) - 
                            Math.abs(gameScriptConfig.passingUnderdogBoost.spreadThreshold);
        const maxEffect = Math.abs(gameScriptConfig.passingUnderdogBoost.maxSpread) - 
                         Math.abs(gameScriptConfig.passingUnderdogBoost.spreadThreshold);
        const posBoost = (spreadEffect / maxEffect) * gameScriptConfig.passingUnderdogBoost.floorMultiplierBoost;
        boost += posBoost;
        reasons.push(`${this.position} underdog +${(posBoost * 100).toFixed(1)}% (spread ${this.spread})`);
      }
    }

    // 3. Team Total Boost for SKILL POSITIONS (uses team_total, not game_total)
    if (gameScriptConfig.teamTotalBoost?.enabled && 
        !this.isDefense() && 
        gameScriptConfig.teamTotalBoost.positions.includes(this.position)) {
      const baseline = gameScriptConfig.teamTotalBoost.baseline;
      if (this.teamTotal !== baseline) {
        const diff = this.teamTotal - baseline;
        let totalBoost = 0;
        
        if (diff > 0) {
          const maxDiff = gameScriptConfig.teamTotalBoost.maxTotal - baseline;
          totalBoost = (Math.min(diff, maxDiff) / maxDiff) * gameScriptConfig.teamTotalBoost.floorMultiplierBoost;
        } else {
          const maxDiff = baseline - gameScriptConfig.teamTotalBoost.minTotal;
          totalBoost = (Math.max(diff, -maxDiff) / maxDiff) * gameScriptConfig.teamTotalBoost.floorMultiplierBoost;
        }
        
        if (Math.abs(totalBoost) > 0.005) {
          boost += totalBoost;
          reasons.push(`Team total ${totalBoost >= 0 ? '+' : ''}${(totalBoost * 100).toFixed(1)}% (implied ${this.teamTotal.toFixed(1)})`);
        }
      }
    }

    // 4. Defense Opponent Total Boost (lower opponent total = better for DEF)
    if (gameScriptConfig.defenseOpponentBoost?.enabled && this.isDefense()) {
      const baseline = gameScriptConfig.defenseOpponentBoost.baseline;
      const diff = baseline - opponentTotal; // Reversed: lower opponent = positive boost
      let defBoost = 0;
      
      if (diff > 0) {
        // Low opponent total: positive boost (good matchup)
        const maxDiff = baseline - gameScriptConfig.defenseOpponentBoost.lowOpponentTotal;
        defBoost = (Math.min(diff, maxDiff) / maxDiff) * gameScriptConfig.defenseOpponentBoost.floorMultiplierBoost;
        if (defBoost > 0.005) {
          reasons.push(`DEF vs weak offense +${(defBoost * 100).toFixed(1)}% (opp implied ${opponentTotal.toFixed(1)})`);
        }
      } else {
        // High opponent total: negative boost (bad matchup)
        const maxDiff = gameScriptConfig.defenseOpponentBoost.highOpponentTotal - baseline;
        defBoost = (Math.max(diff, -maxDiff) / maxDiff) * gameScriptConfig.defenseOpponentBoost.floorMultiplierBoost;
        if (defBoost < -0.005) {
          reasons.push(`DEF vs strong offense ${(defBoost * 100).toFixed(1)}% (opp implied ${opponentTotal.toFixed(1)})`);
        }
      }
      
      if (Math.abs(defBoost) > 0.005) {
        boost += defBoost;
      }
    }

    // Cap at 85% floor multiplier
    const adjustedMultiplier = Math.min(0.85, baseMultiplier + boost);
    
    return { multiplier: adjustedMultiplier, boost, reasons };
  }

  /**
   * Calculate game environment score (0-100)
   * Composite of team total, game script, and matchup
   * @returns {Object} { score, factors, tier }
   */
  calculateGameEnvironmentScore() {
    const config = CASH_GAME_CONFIG.gameEnvironment;
    if (!config?.enabled) {
      return { score: 50, factors: {}, tier: 'neutral' };
    }

    const opponentTotal = this.gameTotal - this.teamTotal;
    const weights = config.weights;

    // 1. Team Total Factor (0-1)
    let teamTotalFactor;
    if (this.isDefense()) {
      // Defense: lower opponent total is better
      const range = config.teamTotalRange;
      teamTotalFactor = 1 - ((opponentTotal - range.min) / (range.max - range.min));
    } else {
      // Skill positions: higher team total is better
      const range = config.teamTotalRange;
      teamTotalFactor = (this.teamTotal - range.min) / (range.max - range.min);
    }
    teamTotalFactor = Math.max(0, Math.min(1, teamTotalFactor));

    // 2. Game Script Factor (0-1) - Position-specific
    let gameScriptFactor;
    if (this.position === 'RB') {
      // RBs prefer being on favorites
      gameScriptFactor = (this.spread - config.spreadRange.min) / (config.spreadRange.max - config.spreadRange.min);
    } else if (['QB', 'WR', 'TE'].includes(this.position)) {
      // Passing game slight boost for underdogs
      gameScriptFactor = 0.5 - (this.spread / 40);
    } else if (this.isDefense()) {
      // Defense prefers being on favorites
      gameScriptFactor = (this.spread - config.spreadRange.min) / (config.spreadRange.max - config.spreadRange.min);
    } else {
      gameScriptFactor = 0.5;
    }
    gameScriptFactor = Math.max(0, Math.min(1, gameScriptFactor));

    // 3. Matchup Factor (0-1)
    const matchupFactor = Math.max(0, Math.min(1, (32 - this.matchupRank) / 31));

    // Calculate weighted composite score (0-100)
    const score = (
      (teamTotalFactor * weights.teamTotal) +
      (gameScriptFactor * weights.gameScript) +
      (matchupFactor * weights.matchup)
    ) * 100;

    // Determine tier
    let tier;
    if (score >= config.thresholds.elite) tier = 'elite';
    else if (score >= config.thresholds.good) tier = 'good';
    else if (score >= config.thresholds.neutral) tier = 'neutral';
    else tier = 'poor';

    // Store on player
    this.gameEnvironmentScore = Math.round(score * 10) / 10;
    this.gameEnvironmentTier = tier;
    this.gameEnvironmentFactors = {
      teamTotal: Math.round(teamTotalFactor * 100),
      gameScript: Math.round(gameScriptFactor * 100),
      matchup: Math.round(matchupFactor * 100)
    };

    return {
      score: this.gameEnvironmentScore,
      factors: this.gameEnvironmentFactors,
      tier: this.gameEnvironmentTier
    };
  }

  /**
   * Calculate value (points per dollar)
   */
  calculateValue() {
    if (this.salary <= 0 || this.projection <= 0) {
      this.value = 0;
      return 0;
    }
    this.value = this.projection / this.salary;
    return this.value;
  }

  /**
   * Calculate floor value (floor points per dollar)
   */
  calculateFloorValue() {
    if (this.salary <= 0 || this.floorPoints <= 0) {
      this.floorValue = 0;
      return 0;
    }
    this.floorValue = this.floorPoints / this.salary;
    return this.floorValue;
  }

  /**
   * Calculate cash score (requires data context for normalization)
   * This is calculated externally by CashScoreCalculator
   */
  setCashScore(score) {
    this.cashScore = score;
  }

  /**
   * Set cash tier based on floor value
   */
  calculateTier() {
    this.cashTier = determineTier(this.floorValue, this.position);
    return this.cashTier;
  }

  // ==========================================================================
  // UTILITY METHODS
  // ==========================================================================

  /**
   * Check if player passes basic cash game filters
   */
  passesBasicFilters() {
    const config = CASH_GAME_CONFIG.filtering;
    
    if (this.salary <= 0) return false;
    if (!this.position) return false;
    if (this.projection < config.minProjection) return false;
    if (!this.isActive) return false;
    
    return true;
  }

  /**
   * Check if player is a defense
   */
  isDefense() {
    return isDefensePosition(this.position);
  }

  /**
   * Convert to plain object for serialization
   */
  toJSON() {
    return {
      playerId: this.playerId,
      playerName: this.playerName,
      player_name: this.playerName, // Backwards compatibility
      position: this.position,
      team: this.team,
      opponent: this.opponent,
      salary: this.salary,
      projection: this.projection,
      projected_points: this.projection, // Backwards compatibility
      projectionLow: this.projectionLow,
      projectionHigh: this.projectionHigh,
      projectionFloor: this.projectionFloor,
      floorPoints: this.floorPoints,
      floor_points: this.floorPoints, // Backwards compatibility
      floorMultiplierBoost: this.floorMultiplierBoost,
      gameScriptReasons: this.gameScriptReasons,
      value: this.value,
      floorValue: this.floorValue,
      floor_value: this.floorValue, // Backwards compatibility
      cashScore: this.cashScore,
      cash_score: this.cashScore, // Backwards compatibility
      cashTier: this.cashTier,
      cash_tier: this.cashTier, // Backwards compatibility
      // Game environment score
      gameEnvironmentScore: this.gameEnvironmentScore,
      game_environment_score: this.gameEnvironmentScore, // Backwards compatibility
      gameEnvironmentTier: this.gameEnvironmentTier,
      game_environment_tier: this.gameEnvironmentTier, // Backwards compatibility
      gameEnvironmentFactors: this.gameEnvironmentFactors,
      snapPct: this.snapPct,
      snap_pct_season: this.snapPct, // Backwards compatibility
      snapPctRecent: this.snapPctRecent,
      roleStabilityScore: this.roleStabilityScore,
      roleVolatility: this.roleVolatility,
      targetShare: this.targetShare,
      touchShare: this.touchShare,
      isActive: this.isActive,
      matchupRank: this.matchupRank,
      opp_rank_vs_pos: this.matchupRank, // Backwards compatibility
      gameTotal: this.gameTotal,
      game_total: this.gameTotal, // Backwards compatibility
      teamTotal: this.teamTotal,
      team_total: this.teamTotal, // Backwards compatibility
      spread: this.spread
    };
  }

  /**
   * Create a copy of the player
   */
  clone() {
    const cloned = new CashPlayer(this._raw);
    cloned.value = this.value;
    cloned.floorValue = this.floorValue;
    cloned.floorPoints = this.floorPoints;
    cloned.cashScore = this.cashScore;
    cloned.cashTier = this.cashTier;
    return cloned;
  }
}

export default CashPlayer;



