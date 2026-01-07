/**
 * PlayerFactory - Factory for creating CashPlayer instances
 * 
 * Converts raw merged data into fully-scored CashPlayer instances.
 * Handles batch processing and score calculation with data context.
 */

import { CashPlayer } from './CashPlayer.js';
import { CASH_GAME_CONFIG } from '../config/CashGameConfig.js';

export class PlayerFactory {
  /**
   * Create CashPlayer instances from raw merged data
   * @param {Array} rawPlayers - Array of raw player objects from data merger
   * @param {Object} options - Optional configuration
   * @returns {Array<CashPlayer>} Array of fully-scored CashPlayer instances
   */
  static createPlayers(rawPlayers, options = {}) {
    if (!rawPlayers || rawPlayers.length === 0) {
      return [];
    }

    const { filter = true, calculateScores = true } = options;

    // Step 1: Create CashPlayer instances
    let players = rawPlayers.map(raw => new CashPlayer(raw));

    // Step 2: Calculate base scores (floor points, value, floor value, game environment)
    if (calculateScores) {
      players.forEach(player => {
        player.calculateFloorPoints();
        player.calculateValue();
        player.calculateFloorValue();
        player.calculateTier();
        player.calculateGameEnvironmentScore();
      });
    }

    // Step 3: Apply basic filters if requested
    if (filter) {
      players = players.filter(player => player.passesBasicFilters());
    }

    // Step 4: Calculate cash scores (requires data context)
    if (calculateScores && players.length > 0) {
      PlayerFactory.calculateCashScores(players);
    }

    return players;
  }

  /**
   * Calculate cash scores for all players using the new formula
   * Requires full player array for data context (normalization)
   * @param {Array<CashPlayer>} players - Array of CashPlayer instances
   */
  static calculateCashScores(players) {
    if (!players || players.length === 0) return;

    // Calculate data context for normalization
    const dataContext = PlayerFactory.calculateDataContext(players);
    if (!dataContext) return;

    const weights = CASH_GAME_CONFIG.cashScoreWeights;

    players.forEach(player => {
      // Scale each component to 0-1 range
      const scaledFloorValue = PlayerFactory._scale(
        player.floorValue, 
        dataContext.floorValueRange
      );
      
      const scaledRoleStability = player.roleStabilityScore; // Already 0-1
      
      const scaledValue = PlayerFactory._scale(
        player.value, 
        dataContext.valueRange
      );
      
      const scaledProjectionFloor = PlayerFactory._scale(
        player.projectionFloor, 
        dataContext.projectionFloorRange
      );
      
      // Matchup: lower rank is better, scale to 0-1
      const scaledMatchup = (32 - player.matchupRank) / 31;

      // Calculate weighted cash score (0-100 scale)
      const cashScore = (
        scaledFloorValue * (weights.floorValue / 100) +
        scaledRoleStability * (weights.roleStability / 100) +
        scaledValue * (weights.value / 100) +
        scaledProjectionFloor * (weights.projectionFloor / 100) +
        scaledMatchup * (weights.matchup / 100)
      ) * 100;

      player.setCashScore(cashScore);
    });
  }

  /**
   * Calculate data context for dynamic scaling
   * @param {Array<CashPlayer>} players - Array of CashPlayer instances
   * @returns {Object|null} Data context with ranges for each metric
   */
  static calculateDataContext(players) {
    if (!players || players.length === 0) return null;

    // Filter valid players
    const validPlayers = players.filter(p => 
      p.salary > 0 && 
      p.projection > 0 && 
      p.floorValue > 0 &&
      p.value > 0
    );

    if (validPlayers.length === 0) return null;

    // Calculate ranges for each metric
    const floorValues = validPlayers.map(p => p.floorValue);
    const values = validPlayers.map(p => p.value);
    const projectionFloors = validPlayers.map(p => p.projectionFloor);

    return {
      floorValueRange: {
        min: Math.min(...floorValues),
        max: Math.max(...floorValues)
      },
      valueRange: {
        min: Math.min(...values),
        max: Math.max(...values)
      },
      projectionFloorRange: {
        min: Math.min(...projectionFloors),
        max: Math.max(...projectionFloors)
      }
    };
  }

  /**
   * Scale a value to 0-1 range based on min/max
   * @param {number} value - Value to scale
   * @param {Object} range - { min, max }
   * @returns {number} Scaled value (0-1)
   */
  static _scale(value, range) {
    if (!range || range.max === range.min) {
      return value === range.min ? 1 : 0;
    }
    const scaled = (value - range.min) / (range.max - range.min);
    return Math.max(0, Math.min(1, scaled));
  }

  /**
   * Create a single CashPlayer from raw data
   * @param {Object} rawPlayer - Raw player data
   * @returns {CashPlayer} CashPlayer instance
   */
  static createPlayer(rawPlayer) {
    const player = new CashPlayer(rawPlayer);
    player.calculateFloorPoints();
    player.calculateValue();
    player.calculateFloorValue();
    player.calculateTier();
    return player;
  }

  /**
   * Convert CashPlayer instances to plain objects
   * Useful for backwards compatibility with existing code
   * @param {Array<CashPlayer>} players - Array of CashPlayer instances
   * @returns {Array<Object>} Array of plain objects
   */
  static toPlainObjects(players) {
    return players.map(p => p.toJSON());
  }

  /**
   * Group players by position
   * @param {Array<CashPlayer>} players - Array of CashPlayer instances
   * @returns {Object} Players grouped by position
   */
  static groupByPosition(players) {
    const grouped = {
      QB: [],
      RB: [],
      WR: [],
      TE: [],
      DEF: []
    };

    players.forEach(player => {
      if (player.isDefense()) {
        grouped.DEF.push(player);
      } else if (grouped[player.position]) {
        grouped[player.position].push(player);
      }
    });

    // Sort each position by cash score (descending)
    Object.keys(grouped).forEach(pos => {
      grouped[pos].sort((a, b) => b.cashScore - a.cashScore);
    });

    return grouped;
  }

  /**
   * Filter players for cash game viability
   * @param {Array<CashPlayer>} players - Array of CashPlayer instances
   * @param {Object} options - Filter options
   * @returns {Array<CashPlayer>} Filtered players
   */
  static filterForCash(players, options = {}) {
    const config = CASH_GAME_CONFIG.filtering;
    const {
      minFloorValue = config.minFloorValue,
      minProjection = config.minProjection,
      minRoleStability = 0,
      excludeTiers = ['FADE']
    } = options;

    return players.filter(player => {
      if (player.projection < minProjection) return false;
      if (player.floorValue < minFloorValue) return false;
      if (player.roleStabilityScore < minRoleStability) return false;
      if (excludeTiers.includes(player.cashTier)) return false;
      return true;
    });
  }

  /**
   * Get top N players by cash score for each position
   * @param {Array<CashPlayer>} players - Array of CashPlayer instances
   * @param {number} n - Number of players per position
   * @returns {Object} Top players by position
   */
  static getTopByPosition(players, n = 10) {
    const grouped = PlayerFactory.groupByPosition(players);
    const result = {};

    Object.keys(grouped).forEach(pos => {
      result[pos] = grouped[pos].slice(0, n);
    });

    return result;
  }
}

export default PlayerFactory;



