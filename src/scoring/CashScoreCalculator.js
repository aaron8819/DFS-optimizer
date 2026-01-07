/**
 * CashScoreCalculator - New Scoring Formula with Role Stability
 * 
 * Implements the updated cash score calculation:
 * - 40% floor_value (floor per dollar)
 * - 25% role_stability (snap %, consistency)
 * - 25% value (projection per dollar)
 * - 8% projection_floor (true 5th percentile)
 * - 2% matchup (tie-breaker only)
 */

import { CASH_GAME_CONFIG } from '../config/CashGameConfig.js';

export class CashScoreCalculator {
  /**
   * Create a CashScoreCalculator with data context
   * @param {Array} players - Array of player objects for context calculation
   */
  constructor(players) {
    this.dataContext = players ? this._calculateDataContext(players) : null;
  }

  /**
   * Calculate data context for dynamic scaling
   * @param {Array} players - Array of player objects
   * @returns {Object} Data context with ranges for each metric
   */
  _calculateDataContext(players) {
    if (!players || players.length === 0) return null;

    // Filter valid players
    const validPlayers = players.filter(p => {
      const salary = p.salary || 0;
      const projection = p.projected_points || p.projection || 0;
      const floorValue = p.floor_value || p.floorValue || 0;
      const value = p.value || 0;
      return salary > 0 && projection > 0 && floorValue > 0 && value > 0;
    });

    if (validPlayers.length === 0) return null;

    // Extract metrics
    const getMetric = (p, ...keys) => {
      for (const key of keys) {
        if (p[key] !== undefined && p[key] !== null) return p[key];
      }
      return 0;
    };

    const floorValues = validPlayers.map(p => getMetric(p, 'floor_value', 'floorValue'));
    const values = validPlayers.map(p => getMetric(p, 'value'));
    const projectionFloors = validPlayers.map(p => getMetric(p, 'projectionFloor', 'projection_floor'));

    return {
      floorValueRange: { min: Math.min(...floorValues), max: Math.max(...floorValues) },
      valueRange: { min: Math.min(...values), max: Math.max(...values) },
      projectionFloorRange: { 
        min: Math.min(...projectionFloors.filter(v => v > 0)), 
        max: Math.max(...projectionFloors) 
      }
    };
  }

  /**
   * Scale a value to 0-1 range
   * @param {number} value - Value to scale
   * @param {Object} range - { min, max }
   * @returns {number} Scaled value (0-1)
   */
  _scale(value, range) {
    if (!range || range.max === range.min) {
      return value === range?.min ? 1 : 0.5;
    }
    const scaled = (value - range.min) / (range.max - range.min);
    return Math.max(0, Math.min(1, scaled));
  }

  /**
   * Calculate cash score using the new weights
   * @param {Object} player - Player object with metrics
   * @returns {number} Cash score (0-100)
   */
  calculateCashScore(player) {
    const weights = CASH_GAME_CONFIG.cashScoreWeights;

    // Get player metrics (handle both naming conventions)
    const floorValue = player.floor_value || player.floorValue || 0;
    const roleStability = player.roleStabilityScore || player.role_stability_score || 0.5;
    const value = player.value || 0;
    const projectionFloor = player.projectionFloor || player.projection_floor || 0;
    const matchupRank = player.opp_rank_vs_pos || player.matchupRank || 16.5;

    // Scale each component
    const scaledFloorValue = this.dataContext 
      ? this._scale(floorValue, this.dataContext.floorValueRange)
      : Math.min(1, floorValue * 3); // Fallback scaling

    const scaledRoleStability = roleStability; // Already 0-1

    const scaledValue = this.dataContext
      ? this._scale(value, this.dataContext.valueRange)
      : Math.min(1, value * 2); // Fallback scaling

    const scaledProjectionFloor = this.dataContext && this.dataContext.projectionFloorRange.max > 0
      ? this._scale(projectionFloor, this.dataContext.projectionFloorRange)
      : Math.min(1, projectionFloor / 15); // Fallback scaling

    const scaledMatchup = (32 - matchupRank) / 31;

    // Calculate weighted score
    const cashScore = (
      scaledFloorValue * (weights.floorValue / 100) +
      scaledRoleStability * (weights.roleStability / 100) +
      scaledValue * (weights.value / 100) +
      scaledProjectionFloor * (weights.projectionFloor / 100) +
      scaledMatchup * (weights.matchup / 100)
    ) * 100;

    return Math.max(0, Math.min(100, cashScore));
  }

  /**
   * Calculate legacy cash score (for backwards compatibility)
   * Uses the old 55/43/2 weights
   * @param {Object} player - Player object
   * @returns {number} Legacy cash score
   */
  calculateLegacyCashScore(player) {
    const weights = CASH_GAME_CONFIG.legacyCashScoreWeights;
    
    const floorValue = player.floor_value || player.floorValue || 0;
    const value = player.value || 0;
    const oppRank = player.opp_rank_vs_pos || player.matchupRank || 16.5;

    // Scale components
    const scaledFloorValue = this.dataContext
      ? this._scale(floorValue, this.dataContext.floorValueRange) * 100
      : floorValue * 200;

    const scaledValue = this.dataContext
      ? this._scale(value, this.dataContext.valueRange) * 100
      : value * 130;

    const scaledOppRank = ((32 - oppRank) / 31) * 100;

    // Calculate weighted score
    const cashScore = (
      (scaledFloorValue * weights.floorValue / 100) +
      (scaledValue * weights.value / 100) +
      (scaledOppRank * weights.oppRank / 100)
    );

    return Math.max(0, cashScore);
  }

  /**
   * Calculate all scores for a player
   * @param {Object} player - Player object
   * @returns {Object} Calculated scores
   */
  calculateAllScores(player) {
    const projection = player.projected_points || player.projection || 0;
    const salary = player.salary || 1;
    
    // Use pre-calculated floor points if available (includes game script adjustments)
    // Otherwise calculate using base multiplier (fallback for legacy code paths)
    let floorPoints = player.floor_points || player.floorPoints;
    if (!floorPoints && projection > 0) {
      const multiplier = CASH_GAME_CONFIG.floor.multipliers[player.position] || 0.5;
      floorPoints = projection * multiplier;
    }

    // Calculate value metrics
    const value = projection > 0 && salary > 0 ? projection / salary : 0;
    const floorValue = floorPoints > 0 && salary > 0 ? floorPoints / salary : 0;

    // Calculate cash score
    const playerWithMetrics = {
      ...player,
      floor_points: floorPoints,
      floor_value: floorValue,
      value: value
    };

    const cashScore = this.calculateCashScore(playerWithMetrics);
    const legacyCashScore = this.calculateLegacyCashScore(playerWithMetrics);

    // Determine tier
    const thresholds = CASH_GAME_CONFIG.tiers;
    let cashTier = 'FADE';
    if (floorValue >= thresholds.lock) cashTier = 'LOCK';
    else if (floorValue >= thresholds.core) cashTier = 'CORE';
    else if (floorValue >= thresholds.fringe) cashTier = 'FRINGE';

    return {
      projected_points: projection,
      floor_points: floorPoints,
      value: value,
      floor_value: floorValue,
      cash_score: cashScore,
      legacy_cash_score: legacyCashScore,
      cash_tier: cashTier
    };
  }

  /**
   * Batch calculate scores for all players
   * @param {Array} players - Array of player objects
   * @returns {Array} Players with calculated scores
   */
  calculateBatchScores(players) {
    // Recalculate context if not set
    if (!this.dataContext) {
      this.dataContext = this._calculateDataContext(players);
    }

    return players.map(player => {
      const scores = this.calculateAllScores(player);
      return { ...player, ...scores };
    });
  }

  /**
   * Static method for convenience - calculate scores for a single player
   * @param {Object} player - Player object
   * @param {Object} dataContext - Optional data context
   * @returns {Object} Player with calculated scores
   */
  static calculatePlayerScores(player, options = {}) {
    const calculator = new CashScoreCalculator(null);
    if (options.dataContext) {
      calculator.dataContext = options.dataContext;
    }
    const scores = calculator.calculateAllScores(player);
    return { ...player, ...scores };
  }

  /**
   * Static method to calculate data context
   * @param {Array} players - Array of player objects
   * @returns {Object|null} Data context
   */
  static calculateDataContext(players) {
    const calculator = new CashScoreCalculator(players);
    return calculator.dataContext;
  }

  /**
   * Calculate floor points for a player
   * @param {Object} player - Player object
   * @returns {number} Floor points
   */
  static calculateFloor(player) {
    const projection = player.projected_points || player.projection || 0;
    if (projection <= 0) return 0;

    const multiplier = CASH_GAME_CONFIG.floor.multipliers[player.position] || 0.5;
    
    // Blend with historical data if available
    const last4Min = player.last_4_min ? parseFloat(player.last_4_min) : null;
    const projectionBasedFloor = projection * multiplier;

    if (last4Min && last4Min > 0 && last4Min < projection * 2) {
      // Blend: 70% projection-based, 30% last4
      return (projectionBasedFloor * 0.7) + (last4Min * 0.3);
    }

    return projectionBasedFloor;
  }
}

export default CashScoreCalculator;


