/**
 * ConstraintValidator - Unified Constraint Checking for Lineups
 * 
 * Consolidates all constraint validation into one module.
 * Provides both validation errors and warnings.
 */

import { CASH_GAME_CONFIG, isDefensePosition } from '../config/CashGameConfig.js';

export class ConstraintValidator {
  /**
   * Create a constraint validator
   * @param {Object} constraints - Optional constraint overrides
   */
  constructor(constraints = {}) {
    this.constraints = { ...CASH_GAME_CONFIG, ...constraints };
  }

  /**
   * Validate a lineup against all constraints
   * @param {Array} lineup - Array of players
   * @returns {Object} { valid: boolean, errors: Array, warnings: Array }
   */
  validateLineup(lineup) {
    const errors = [];
    const warnings = [];

    if (!lineup || lineup.length === 0) {
      errors.push({ type: 'EMPTY', message: 'Lineup is empty' });
      return { valid: false, errors, warnings };
    }

    // Check salary cap
    const salaryError = this._checkSalary(lineup);
    if (salaryError) errors.push(salaryError);

    // Check position requirements
    const positionErrors = this._checkPositions(lineup);
    errors.push(...positionErrors);

    // Check total lineup size
    const sizeError = this._checkSize(lineup);
    if (sizeError) errors.push(sizeError);

    // Check team diversity
    const teamError = this._checkTeamDiversity(lineup);
    if (teamError) errors.push(teamError);

    // Check QB stacking
    const stackError = this._checkQBStack(lineup);
    if (stackError) errors.push(stackError);

    // Check offense vs opposing DEF
    const correlationError = this._checkOffenseVsDef(lineup);
    if (correlationError) errors.push(correlationError);

    // Generate warnings
    const lineupWarnings = this._checkWarnings(lineup);
    warnings.push(...lineupWarnings);

    return {
      valid: errors.length === 0,
      errors,
      warnings
    };
  }

  /**
   * Check salary constraint
   */
  _checkSalary(lineup) {
    const totalSalary = lineup.reduce((sum, p) => sum + (p.salary || 0), 0);
    
    if (totalSalary > this.constraints.salaryCap) {
      return {
        type: 'SALARY',
        message: `Exceeds salary cap: $${totalSalary.toFixed(2)} > $${this.constraints.salaryCap}`
      };
    }
    
    return null;
  }

  /**
   * Check position requirements
   */
  _checkPositions(lineup) {
    const errors = [];
    const counts = this._getPositionCounts(lineup);
    const { roster } = this.constraints;

    // QB: exactly 1
    if (counts.QB !== 1) {
      errors.push({
        type: 'POSITION',
        message: `QB count: ${counts.QB}, required: 1`
      });
    }

    // DEF: exactly 1
    if (counts.DEF !== 1) {
      errors.push({
        type: 'POSITION',
        message: `DEF count: ${counts.DEF}, required: 1`
      });
    }

    // RB: 2-3
    if (counts.RB < roster.RB.min) {
      errors.push({
        type: 'POSITION',
        message: `RB count: ${counts.RB}, required: at least ${roster.RB.min}`
      });
    }
    if (counts.RB > roster.RB.max) {
      errors.push({
        type: 'POSITION',
        message: `RB count: ${counts.RB}, maximum: ${roster.RB.max}`
      });
    }

    // WR: 3-4
    if (counts.WR < roster.WR.min) {
      errors.push({
        type: 'POSITION',
        message: `WR count: ${counts.WR}, required: at least ${roster.WR.min}`
      });
    }
    if (counts.WR > roster.WR.max) {
      errors.push({
        type: 'POSITION',
        message: `WR count: ${counts.WR}, maximum: ${roster.WR.max}`
      });
    }

    // TE: 1-2
    if (counts.TE < roster.TE.min) {
      errors.push({
        type: 'POSITION',
        message: `TE count: ${counts.TE}, required: at least ${roster.TE.min}`
      });
    }
    if (counts.TE > roster.TE.max) {
      errors.push({
        type: 'POSITION',
        message: `TE count: ${counts.TE}, maximum: ${roster.TE.max}`
      });
    }

    // FLEX: RB + WR + TE should be 7 (2 RB + 3 WR + 1 TE + 1 FLEX)
    const flexCount = counts.RB + counts.WR + counts.TE;
    if (flexCount !== 7) {
      errors.push({
        type: 'POSITION',
        message: `Total RB+WR+TE: ${flexCount}, expected: 7 (includes FLEX)`
      });
    }

    return errors;
  }

  /**
   * Check total lineup size
   */
  _checkSize(lineup) {
    const { roster } = this.constraints;
    
    if (lineup.length !== roster.total) {
      return {
        type: 'SIZE',
        message: `Lineup size: ${lineup.length}, required: ${roster.total}`
      };
    }
    
    return null;
  }

  /**
   * Check team diversity
   */
  _checkTeamDiversity(lineup) {
    const { correlation } = this.constraints;
    const teamCounts = {};

    lineup.forEach(p => {
      if (p.team) {
        teamCounts[p.team] = (teamCounts[p.team] || 0) + 1;
      }
    });

    const maxCount = Math.max(...Object.values(teamCounts));
    
    if (maxCount > correlation.maxSameTeam) {
      const team = Object.keys(teamCounts).find(t => teamCounts[t] === maxCount);
      return {
        type: 'TEAM_DIVERSITY',
        message: `Too many players from ${team}: ${maxCount} (max: ${correlation.maxSameTeam})`
      };
    }
    
    return null;
  }

  /**
   * Check QB stacking constraint
   */
  _checkQBStack(lineup) {
    const { correlation } = this.constraints;
    const qb = lineup.find(p => p.position === 'QB');
    
    if (!qb || !qb.team) return null;

    const teammates = lineup.filter(p => 
      p.team === qb.team &&
      p.position !== 'QB' &&
      !isDefensePosition(p.position)
    );

    if (teammates.length > correlation.maxQBPassCatchers) {
      return {
        type: 'QB_STACK',
        message: `QB stack too large: ${teammates.length} teammates (max: ${correlation.maxQBPassCatchers})`
      };
    }
    
    return null;
  }

  /**
   * Check offense vs opposing DEF constraint
   */
  _checkOffenseVsDef(lineup) {
    const { correlation } = this.constraints;
    
    if (!correlation.blockOffenseVsOpposingDef) return null;

    const defenses = lineup.filter(p => isDefensePosition(p.position));
    if (defenses.length === 0) return null;

    const def = defenses[0];
    if (!def.team || !def.opponent) return null;

    // Check if any offensive player faces the defense
    const conflictingPlayer = lineup.find(p => {
      if (isDefensePosition(p.position)) return false;
      if (!p.team || !p.opponent) return false;

      // Offense from team facing our defense
      return p.team === def.opponent && p.opponent === def.team;
    });

    if (conflictingPlayer) {
      return {
        type: 'OFFENSE_VS_DEF',
        message: `${conflictingPlayer.playerName || conflictingPlayer.player_name} (${conflictingPlayer.team}) faces ${def.team} defense`
      };
    }
    
    return null;
  }

  /**
   * Check for warnings (not errors, but concerning patterns)
   */
  _checkWarnings(lineup) {
    const warnings = [];
    const { roleStability, tiers } = this.constraints;

    // Check for low usage players
    const lowUsagePlayers = lineup.filter(p => {
      if (isDefensePosition(p.position)) return false;
      const snapPct = p.snapPct || p.snap_pct_season || null;
      if (snapPct === null) return false;
      return snapPct < roleStability.minSnapPctForCash;
    });

    if (lowUsagePlayers.length >= 2) {
      warnings.push({
        type: 'FRAGILE',
        message: `${lowUsagePlayers.length} players with <${roleStability.minSnapPctForCash}% snap share: ${lowUsagePlayers.map(p => p.playerName || p.player_name).join(', ')}`
      });
    }

    // Check for FRINGE or FADE tier players
    const riskyPlayers = lineup.filter(p => {
      const tier = p.cashTier || p.cash_tier;
      return tier === 'FRINGE' || tier === 'FADE';
    });

    if (riskyPlayers.length >= 2) {
      warnings.push({
        type: 'RISKY_TIERS',
        message: `${riskyPlayers.length} players are FRINGE/FADE tier: ${riskyPlayers.map(p => p.playerName || p.player_name).join(', ')}`
      });
    }

    // Check for high role volatility
    const volatilePlayers = lineup.filter(p => {
      if (isDefensePosition(p.position)) return false;
      const volatility = p.roleVolatility || p.role_volatility || 0;
      return volatility > 0.5;
    });

    if (volatilePlayers.length >= 2) {
      warnings.push({
        type: 'HIGH_VOLATILITY',
        message: `${volatilePlayers.length} players have high role volatility`
      });
    }

    // Check salary utilization
    const totalSalary = lineup.reduce((sum, p) => sum + (p.salary || 0), 0);
    const remaining = this.constraints.salaryCap - totalSalary;
    
    if (remaining > this.constraints.maxSalaryRemaining * 2) {
      warnings.push({
        type: 'SALARY_UNUSED',
        message: `$${remaining.toFixed(2)} salary remaining (target: ≤$${this.constraints.maxSalaryRemaining})`
      });
    }

    return warnings;
  }

  /**
   * Get position counts from lineup
   */
  _getPositionCounts(lineup) {
    const counts = { QB: 0, RB: 0, WR: 0, TE: 0, DEF: 0 };

    lineup.forEach(p => {
      if (isDefensePosition(p.position)) {
        counts.DEF++;
      } else if (counts[p.position] !== undefined) {
        counts[p.position]++;
      }
    });

    return counts;
  }

  /**
   * Quick validation check (returns boolean only)
   * @param {Array} lineup - Array of players
   * @returns {boolean} True if valid
   */
  isValid(lineup) {
    return this.validateLineup(lineup).valid;
  }
}

export default ConstraintValidator;





