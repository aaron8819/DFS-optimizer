/**
 * OptimizerFactory - Factory for creating optimizer instances
 * 
 * Returns the ILP optimizer for optimal lineup generation.
 */

import { ILPOptimizer } from './ILPOptimizer.js';
import { CASH_GAME_CONFIG } from '../config/CashGameConfig.js';

/**
 * Create an optimizer instance
 * @param {Array} players - Array of player objects
 * @param {Object} constraints - Optional constraint overrides
 * @returns {Object} Optimizer instance
 */
export function createOptimizer(players, constraints = {}) {
  return new ILPOptimizer(players, constraints);
}

/**
 * Optimize lineup using ILP
 * @param {Array} players - Array of player objects
 * @param {Object} options - Optimization options
 * @returns {Promise<Object>} Optimization result
 */
export async function optimizeLineup(players, options = {}) {
  const {
    lockedPlayers = [],
    constraints = {}
  } = options;

  // Pass lockedPlayers to constructor so they aren't filtered out
  const ilpOptimizer = new ILPOptimizer(players, constraints, lockedPlayers);
  const lineup = await ilpOptimizer.optimize(lockedPlayers);
  
  if (!lineup || lineup.length !== 9) {
    throw new Error('Optimization failed: Could not generate valid lineup');
  }

  // Include warnings from locked player validation
  const warnings = ilpOptimizer.lockedPlayerWarnings || [];

  return {
    lineup,
    method: 'ilp',
    stats: calculateLineupStats(lineup),
    lockedPlayerWarnings: warnings
  };
}

/**
 * Calculate lineup statistics
 * @param {Array} lineup - Array of players in lineup
 * @returns {Object} Lineup statistics
 */
function calculateLineupStats(lineup) {
  if (!lineup || lineup.length === 0) {
    return {
      totalSalary: 0,
      salaryRemaining: CASH_GAME_CONFIG.salaryCap,
      totalProjection: 0,
      totalFloor: 0,
      avgCashScore: 0,
      avgFloorValue: 0
    };
  }

  const totalSalary = lineup.reduce((sum, p) => sum + (p.salary || 0), 0);
  const totalProjection = lineup.reduce((sum, p) => 
    sum + (p.projection || p.projected_points || 0), 0);
  const totalFloor = lineup.reduce((sum, p) => 
    sum + (p.floorPoints || p.floor_points || 0), 0);
  const totalCashScore = lineup.reduce((sum, p) => 
    sum + (p.cashScore || p.cash_score || 0), 0);
  const totalFloorValue = lineup.reduce((sum, p) => 
    sum + (p.floorValue || p.floor_value || 0), 0);

  return {
    totalSalary,
    salaryRemaining: CASH_GAME_CONFIG.salaryCap - totalSalary,
    totalProjection,
    totalProjected: totalProjection, // Alias
    totalFloor,
    avgCashScore: totalCashScore / lineup.length,
    avgFloorValue: totalFloorValue / lineup.length
  };
}

export { ILPOptimizer, calculateLineupStats };
export default createOptimizer;
