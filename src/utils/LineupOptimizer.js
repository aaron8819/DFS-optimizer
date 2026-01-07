/**
 * Lineup Optimizer for Yahoo DFS Cash Games
 * 
 * V2 Implementation - Uses ILP-based optimization with role stability scoring
 * 
 * This module provides:
 * - optimizeV2: Main optimization method using ILP solver
 * - generateLineupsV2: Generate multiple lineup variations
 * - calculateLineupStats: Helper for lineup statistics
 */

import { Logger } from './Logger';
import { CASH_GAME_CONFIG } from '../config/CashGameConfig.js';
import { PlayerFactory } from '../models/PlayerFactory.js';
import { ConstraintValidator } from '../optimizer/ConstraintValidator.js';
import { LineupEvaluator } from '../optimizer/LineupEvaluator.js';
import { optimizeLineup as optimizeLineupV2 } from '../optimizer/OptimizerFactory.js';

export const LineupOptimizer = {
  /**
   * Default constraints for Yahoo DFS - delegates to centralized config
   */
  DEFAULT_CONSTRAINTS: {
    salaryCap: CASH_GAME_CONFIG.salaryCap,
    maxSalaryRemaining: CASH_GAME_CONFIG.maxSalaryRemaining,
    positions: {
      QB: 1,
      RB: 2,
      WR: 3,
      TE: 1,
      FLEX: 1, // Can be RB, WR, or TE
      DEF: 1,
      DST: 1,
      'D/ST': 1
    }
  },

  /**
   * Calculate lineup statistics
   * @param {Array} lineup - Array of player objects in the lineup
   * @param {Object} constraints - Optional constraints (for salary cap)
   * @returns {Object} Statistics including totalSalary, totalProjected, totalFloor, etc.
   */
  calculateLineupStats: (lineup, constraints = null) => {
    if (!lineup || lineup.length === 0) {
      return {
        totalSalary: 0,
        salaryRemaining: CASH_GAME_CONFIG.salaryCap,
        totalProjected: 0,
        totalProjection: 0,
        totalFloor: 0,
        avgCashScore: 0,
        avgFloorValue: 0
      };
    }

    const salaryCap = constraints?.salaryCap || CASH_GAME_CONFIG.salaryCap;
    
    const totalSalary = lineup.reduce((sum, p) => sum + (p.salary || 0), 0);
    const totalProjected = lineup.reduce((sum, p) => sum + (p.projected_points || p.yahoo_projection || 0), 0);
    const totalFloor = lineup.reduce((sum, p) => {
      const proj = p.projected_points || p.yahoo_projection || 0;
      const floorMult = CASH_GAME_CONFIG.floor?.multipliers?.[p.position] || 0.6;
      return sum + (p.floor_points || proj * floorMult);
    }, 0);
    const avgCashScore = lineup.reduce((sum, p) => sum + (p.cash_score || 0), 0) / lineup.length;
    const avgFloorValue = lineup.reduce((sum, p) => sum + (p.floor_value || 0), 0) / lineup.length;

    return {
      totalSalary,
      salaryRemaining: salaryCap - totalSalary,
      totalProjected,
      totalProjection: totalProjected, // Alias
      totalFloor,
      avgCashScore,
      avgFloorValue
    };
  },

  /**
   * Primary optimization method using ILP solver
   * @param {Array} rawPlayers - Raw player data from data merger
   * @param {Object} constraints - Optional constraint overrides
   * @param {Array} lockedPlayers - Optional locked players
   * @returns {Promise<Object>} Optimization result with lineup, stats, warnings, explanation
   */
  optimizeV2: async (rawPlayers, constraints = {}, lockedPlayers = []) => {
    Logger.info('\n═══════════════════════════════════════════════════════════');
    Logger.info('🚀 STARTING V2 ILP LINEUP OPTIMIZATION');
    Logger.info('═══════════════════════════════════════════════════════════');

    // Convert to CashPlayer model with new scoring
    const cashPlayers = PlayerFactory.createPlayers(rawPlayers);
    Logger.info(`Prepared ${cashPlayers.length} players with new cash scoring`);

    // Create and run optimizer
    const result = await optimizeLineupV2(cashPlayers, {
      lockedPlayers,
      constraints: { ...CASH_GAME_CONFIG, ...constraints }
    });

    // Validate
    const validator = new ConstraintValidator(constraints);
    const validation = validator.validateLineup(result.lineup);

    if (!validation.valid) {
      Logger.error(`Validation failed: ${validation.errors.map(e => e.message).join(', ')}`);
      throw new Error(`Invalid lineup: ${validation.errors.map(e => e.message).join(', ')}`);
    }

    // Evaluate
    const evaluator = new LineupEvaluator(result.lineup, cashPlayers);
    const stats = evaluator.getStats();
    const fragility = evaluator.getFragilityScore();

    Logger.info('\n═══════════════════════════════════════════════════════════');
    Logger.info('✅ V2 LINEUP OPTIMIZATION COMPLETE');
    Logger.info(`Method: ${result.method}`);
    Logger.info(`Total Salary: $${stats.totalSalary.toFixed(2)} (Remaining: $${stats.salaryRemaining.toFixed(2)})`);
    Logger.info(`Total Projection: ${stats.totalProjection.toFixed(1)} points`);
    Logger.info(`Fragility: ${fragility.rating} (${fragility.score})`);
    Logger.info('═══════════════════════════════════════════════════════════\n');

    // Convert to plain objects for compatibility
    const lineupObjects = PlayerFactory.toPlainObjects(result.lineup);

    return {
      lineup: lineupObjects,
      stats,
      warnings: validation.warnings,
      method: result.method,
      explanation: evaluator.explainSelections(),
      fragility
    };
  },

  /**
   * Generate multiple lineups using the V2 ILP optimizer
   * @param {Array} players - Raw player data
   * @param {number} count - Number of lineups to generate (currently returns 1)
   * @param {Object} constraints - Optional constraint overrides
   * @param {Array} lockedPlayers - Optional locked players
   * @returns {Promise<Array>} Array of optimization results
   */
  generateLineupsV2: async (players, count = 1, constraints = {}, lockedPlayers = []) => {
    const lineups = [];
    
    try {
      const result = await LineupOptimizer.optimizeV2(
        players, 
        constraints, 
        lockedPlayers
      );
      
      if (result && result.lineup) {
        result.strategy = 'Optimal (ILP)';
        lineups.push(result);
      }
    } catch (error) {
      Logger.warn(`ILP optimization failed: ${error.message}`);
    }

    return lineups;
  }
};
