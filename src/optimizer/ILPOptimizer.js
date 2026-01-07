/**
 * ILPOptimizer - Integer Linear Programming Based Optimal Lineup Generation
 * 
 * Uses the HiGHS solver for optimal cash-game lineup optimization.
 * This provides provably optimal lineups given the constraints.
 * 
 * Decision variables: x[i] ∈ {0, 1} for each player i
 * 
 * Objective: Maximize Σ projected_points[i] × x[i]
 * 
 * Key Constraints:
 *   - Floor safety: Σ floor_points[i] × x[i] >= 85 (configurable)
 *   - Salary cap: Σ salary[i] × x[i] <= 200
 *   - Minimum salary: Σ salary[i] × x[i] >= 195 (use the cap!)
 *   - High salary players: At least 3 players with salary >= $25
 *   - Position requirements (1 QB, 2+ RB, 3+ WR, 1+ TE, 1 DEF)
 *   - Team size (exactly 9 players)
 *   - Team diversity (max 3 from same team)
 * 
 * This approach separates the optimization objective (maximize projection)
 * from the safety constraint (minimum floor), which is more theoretically
 * sound than optimizing a composite "cash score" metric.
 */

import { CASH_GAME_CONFIG, isDefensePosition, determineTier } from '../config/CashGameConfig.js';

export class ILPOptimizer {
  /**
   * Create an ILP optimizer
   * @param {Array} players - Array of player objects (CashPlayer or plain objects)
   * @param {Object} constraints - Optional constraint overrides
   * @param {Array} lockedPlayers - Optional locked players (used to preserve them during filtering)
   */
  constructor(players, constraints = {}, lockedPlayers = []) {
    this.constraints = { ...CASH_GAME_CONFIG, ...constraints };
    this.solver = null;
    this._initialized = false;
    this.lockedPlayers = lockedPlayers;
    this.lockedPlayerWarnings = [];
    
    // Store unfiltered players for locked player lookup
    this._unfilteredPlayers = players;
    
    // Filter players based on optimizer settings, but preserve locked players
    this.players = this._filterPlayers(players, lockedPlayers);
    
    console.log(`📊 ILP Optimizer initialized with ${this.players.length} players (filtered from ${players.length})`);
  }

  /**
   * Filter players based on optimizer settings
   * Removes players that don't meet minimum thresholds for cash games
   * IMPORTANT: Locked players are NEVER filtered out
   * @param {Array} players - Raw player array
   * @param {Array} lockedPlayers - Locked players to preserve
   * @returns {Array} Filtered players
   */
  _filterPlayers(players, lockedPlayers = []) {
    const { optimizer } = this.constraints;
    const minFloorValue = optimizer?.minPlayerFloorValue || 0;
    const excludeFade = optimizer?.excludeFadeTier !== false;

    // Create a set of locked player keys for fast lookup
    const lockedKeys = new Set(lockedPlayers.map(lp => this._getLockedPlayerKey(lp)));

    return players.filter(player => {
      const playerKey = this._getPlayerKey(player);
      const isLocked = lockedKeys.has(playerKey);

      // Must have valid salary and projection
      const salary = player.salary || 0;
      const projection = this._getPlayerProjection(player);
      if (salary <= 0 || projection <= 0) {
        if (isLocked) {
          console.warn(`⚠️ Locked player ${player.playerName || player.player_name} has invalid salary ($${salary}) or projection (${projection})`);
          this.lockedPlayerWarnings.push({
            player: player.playerName || player.player_name,
            reason: `Invalid salary ($${salary}) or projection (${projection})`
          });
        }
        // Still include locked players even with bad data
        return isLocked;
      }

      // Check minimum floor value (skip for locked players)
      const floorValue = player.floorValue || player.floor_value || 0;
      if (!isLocked && minFloorValue > 0 && floorValue < minFloorValue) {
        return false;
      }

      // Optionally exclude FADE tier players (skip for locked players)
      if (!isLocked && excludeFade) {
        const tier = player.cashTier || player.cash_tier || determineTier(floorValue);
        if (tier === 'FADE') {
          return false;
        }
      }

      // Warn if locked player would normally be filtered
      if (isLocked) {
        const tier = player.cashTier || player.cash_tier || determineTier(floorValue);
        if (floorValue < minFloorValue || tier === 'FADE') {
          console.warn(`⚠️ Locked player ${player.playerName || player.player_name} has low floor value (${floorValue.toFixed(3)}) or is ${tier} tier - lineup may have reduced floor`);
          this.lockedPlayerWarnings.push({
            player: player.playerName || player.player_name,
            reason: `Low floor value (${floorValue.toFixed(3)}) or ${tier} tier`,
            tier,
            floorValue
          });
        }
      }

      return true;
    });
  }

  /**
   * Initialize the HiGHS solver
   */
  async initialize() {
    if (this._initialized) return;
    
    try {
      // Dynamic import for browser/node compatibility
      const highs = await import('highs');
      
      // Use locateFile to point to the WASM in the public folder
      this.solver = await highs.default({
        locateFile: (file) => {
          // In browser, serve from root (public folder)
          if (file === 'highs.wasm') {
            return '/highs.wasm';
          }
          return file;
        }
      });
      this._initialized = true;
    } catch (error) {
      console.error('Failed to initialize HiGHS solver:', error);
      throw new Error(`ILP solver initialization failed: ${error.message}`);
    }
  }

  /**
   * Optimize lineup using ILP
   * @param {Array} lockedPlayers - Optional array of locked players
   * @returns {Promise<Array>} Optimal lineup
   */
  async optimize(lockedPlayers = []) {
    if (!this._initialized) {
      await this.initialize();
    }

    // Validate locked players are in the player pool
    const lockedValidation = this._validateLockedPlayers(lockedPlayers);
    if (!lockedValidation.valid) {
      console.error('❌ Locked player validation failed:');
      lockedValidation.errors.forEach(err => console.error(`   - ${err}`));
      throw new Error(`Locked player validation failed: ${lockedValidation.errors.join('; ')}`);
    }

    // Try optimization with current constraints
    let result = await this._tryOptimize(lockedPlayers);
    
    // If infeasible, try relaxing constraints (with or without locked players)
    if (result.status === 'Infeasible') {
      const reason = lockedPlayers.length > 0 
        ? 'with locked players' 
        : 'with current player pool';
      console.warn(`⚠️ Initial optimization infeasible ${reason} - trying relaxed constraints...`);
      result = await this._tryOptimizeWithRelaxedConstraints(lockedPlayers);
    }

    if (result.status !== 'Optimal') {
      const diagInfo = this._diagnoseInfeasibility(lockedPlayers);
      console.error('❌ ILP optimization failed - constraints cannot be satisfied');
      console.error(diagInfo);
      throw new Error(`ILP solver did not find optimal solution: ${result.status}. ${diagInfo}`);
    }

    return result.lineup;
  }

  /**
   * Try to solve the optimization problem
   * @param {Array} lockedPlayers - Locked players
   * @param {Object} overrides - Optional constraint overrides
   * @returns {Object} { status, lineup }
   */
  async _tryOptimize(lockedPlayers, overrides = {}) {
    const model = this._buildModel(lockedPlayers, overrides);
    
    try {
      const result = this.solver.solve(model);
      
      if (result.Status === 'Optimal') {
        return {
          status: 'Optimal',
          lineup: this._extractLineup(result)
        };
      }
      
      return { status: result.Status, lineup: null };
    } catch (error) {
      console.error('Solver error:', error);
      return { status: 'Error', lineup: null };
    }
  }

  /**
   * Try optimization with progressively relaxed constraints
   * @param {Array} lockedPlayers - Locked players
   * @returns {Object} { status, lineup }
   */
  async _tryOptimizeWithRelaxedConstraints(lockedPlayers) {
    const { optimizer } = this.constraints;
    const originalFloor = optimizer?.floorPointsMinimum || 70;
    const hasLockedPlayers = lockedPlayers.length > 0;
    const reason = hasLockedPlayers ? 'to accommodate locked players' : 'to find valid lineup';
    
    // Calculate actual floor from locked players
    let lockedFloor = 0;
    for (const lp of lockedPlayers) {
      const idx = this._findPlayerIndex(lp);
      if (idx >= 0) {
        lockedFloor += this._getPlayerFloorPoints(this.players[idx]);
      }
    }

    // Step 1: Try reducing floor constraint progressively
    const reductions = [10, 20, 30]; // Reduce by 10, 20, 30 points
    
    for (const reduction of reductions) {
      const relaxedFloor = Math.max(40, originalFloor - reduction);
      console.log(`📊 Trying with relaxed floor constraint: ${relaxedFloor} (reduced by ${reduction})`);
      
      const result = await this._tryOptimize(lockedPlayers, { 
        floorMinimum: relaxedFloor 
      });
      
      if (result.status === 'Optimal') {
        console.warn(`✅ Found solution with relaxed floor constraint (${relaxedFloor} instead of ${originalFloor})`);
        this.lockedPlayerWarnings.push({
          player: 'Lineup',
          reason: `Floor constraint relaxed from ${originalFloor} to ${relaxedFloor} ${reason}`,
          severity: 'warning'
        });
        return result;
      }
    }

    // Step 2: Try without minimum salary constraint
    console.log('📊 Trying without minimum salary constraint...');
    let result = await this._tryOptimize(lockedPlayers, { 
      floorMinimum: 40,
      skipMinSalary: true 
    });
    
    if (result.status === 'Optimal') {
      console.warn('✅ Found solution by relaxing floor and salary constraints');
      this.lockedPlayerWarnings.push({
        player: 'Lineup',
        reason: `Floor and minimum salary constraints relaxed ${reason}`,
        severity: 'warning'
      });
      return result;
    }

    // Step 3: Try without high-salary constraint
    console.log('📊 Trying without high-salary player constraint...');
    result = await this._tryOptimize(lockedPlayers, { 
      floorMinimum: 40,
      skipMinSalary: true,
      skipHighSalary: true
    });
    
    if (result.status === 'Optimal') {
      console.warn('✅ Found solution by relaxing floor, salary, and high-salary constraints');
      this.lockedPlayerWarnings.push({
        player: 'Lineup',
        reason: `Multiple constraints relaxed ${reason}`,
        severity: 'warning'
      });
      return result;
    }

    return { status: 'Infeasible', lineup: null };
  }

  /**
   * Validate that all locked players exist in the player pool
   * @param {Array} lockedPlayers - Locked players to validate
   * @returns {Object} { valid: boolean, errors: string[] }
   */
  _validateLockedPlayers(lockedPlayers) {
    const errors = [];
    
    for (const lp of lockedPlayers) {
      const idx = this._findPlayerIndex(lp);
      const name = lp.name || lp.playerName || lp.player_name || 'Unknown';
      
      if (idx < 0) {
        // Check if player exists in unfiltered pool
        const unfilteredIdx = this._unfilteredPlayers.findIndex(p => {
          const pName = (p.playerName || p.player_name || '').toLowerCase();
          return pName === name.toLowerCase();
        });
        
        if (unfilteredIdx >= 0) {
          const player = this._unfilteredPlayers[unfilteredIdx];
          const floorValue = player.floorValue || player.floor_value || 0;
          const tier = player.cashTier || player.cash_tier || determineTier(floorValue);
          errors.push(`${name} was filtered out (tier: ${tier}, floor value: ${floorValue.toFixed(3)}). Player may have low projections or be in FADE tier.`);
        } else {
          errors.push(`${name} not found in player data. Check that the player name matches exactly.`);
        }
      }
    }
    
    return {
      valid: errors.length === 0,
      errors
    };
  }

  /**
   * Diagnose why the optimization was infeasible
   * @param {Array} lockedPlayers - Locked players
   * @returns {string} Diagnostic information
   */
  _diagnoseInfeasibility(lockedPlayers) {
    const diagnostics = [];
    const { salaryCap, minHighSalaryPlayers, highSalaryThreshold, optimizer } = this.constraints;
    const minSalary = salaryCap - (this.constraints.maxSalaryRemaining || 5);
    const floorMinimum = optimizer?.floorPointsMinimum || 70;

    // Calculate locked player stats
    let lockedSalary = 0;
    let lockedFloor = 0;
    let lockedHighSalary = 0;
    const lockedPositions = {};

    for (const lp of lockedPlayers) {
      const idx = this._findPlayerIndex(lp);
      if (idx >= 0) {
        const player = this.players[idx];
        lockedSalary += player.salary || 0;
        lockedFloor += this._getPlayerFloorPoints(player);
        if ((player.salary || 0) >= highSalaryThreshold) lockedHighSalary++;
        const pos = player.position || 'UNKNOWN';
        lockedPositions[pos] = (lockedPositions[pos] || 0) + 1;
      }
    }

    const remainingSlots = 9 - lockedPlayers.length;
    const remainingSalaryCap = salaryCap - lockedSalary;
    const remainingMinSalary = minSalary - lockedSalary;
    const remainingFloorNeeded = floorMinimum - lockedFloor;
    const remainingHighSalary = Math.max(0, minHighSalaryPlayers - lockedHighSalary);

    diagnostics.push(`Locked players: ${lockedPlayers.length} (salary: $${lockedSalary}, floor: ${lockedFloor.toFixed(1)} pts)`);
    diagnostics.push(`Remaining: ${remainingSlots} slots, $${remainingMinSalary.toFixed(0)}-$${remainingSalaryCap.toFixed(0)} salary range`);
    diagnostics.push(`Need: ${remainingFloorNeeded.toFixed(1)} more floor pts, ${remainingHighSalary} more high-salary players`);
    
    // Analyze available player pool
    const positionCounts = {};
    let highSalaryCount = 0;
    let totalFloorAvailable = 0;
    
    this.players.forEach(p => {
      const pos = p.position || 'UNKNOWN';
      positionCounts[pos] = (positionCounts[pos] || 0) + 1;
      if ((p.salary || 0) >= highSalaryThreshold) highSalaryCount++;
      totalFloorAvailable += this._getPlayerFloorPoints(p);
    });
    
    diagnostics.push(`\nPlayer pool: ${this.players.length} players after filtering`);
    diagnostics.push(`Positions: QB:${positionCounts['QB']||0} RB:${positionCounts['RB']||0} WR:${positionCounts['WR']||0} TE:${positionCounts['TE']||0} DEF:${(positionCounts['DEF']||0)+(positionCounts['DST']||0)}`);
    diagnostics.push(`High-salary players (>=$${highSalaryThreshold}): ${highSalaryCount}`);
    
    // Check for position conflicts
    if (lockedPositions['QB'] > 1) {
      diagnostics.push('⚠️ Multiple QBs locked - only 1 QB allowed in lineup!');
    }

    // Check if salary range is too tight
    const avgSalaryNeeded = remainingMinSalary / remainingSlots;
    const avgSalaryMax = remainingSalaryCap / remainingSlots;
    if (avgSalaryNeeded > avgSalaryMax) {
      diagnostics.push(`⚠️ Salary constraint impossible: need avg $${avgSalaryNeeded.toFixed(1)} but max $${avgSalaryMax.toFixed(1)} per player`);
    }

    // Check floor feasibility
    const avgFloorNeeded = remainingFloorNeeded / remainingSlots;
    if (avgFloorNeeded > 10) {
      diagnostics.push(`⚠️ Floor constraint very tight: need avg ${avgFloorNeeded.toFixed(1)} floor pts per remaining player`);
    }
    
    // Check high-salary availability
    if (highSalaryCount < minHighSalaryPlayers) {
      diagnostics.push(`⚠️ Not enough high-salary players: only ${highSalaryCount} available, need ${minHighSalaryPlayers}`);
    }
    
    // Check position availability
    const minRequired = { QB: 1, RB: 2, WR: 3, TE: 1, DEF: 1 };
    for (const [pos, min] of Object.entries(minRequired)) {
      const available = pos === 'DEF' 
        ? (positionCounts['DEF'] || 0) + (positionCounts['DST'] || 0) + (positionCounts['D/ST'] || 0)
        : (positionCounts[pos] || 0);
      if (available < min) {
        diagnostics.push(`⚠️ Not enough ${pos} players: only ${available} available, need at least ${min}`);
      }
    }

    return diagnostics.join('\n');
  }

  /**
   * Build the LP model string for HiGHS
   * @param {Array} lockedPlayers - Locked players
   * @param {Object} overrides - Optional constraint overrides for relaxation
   * @returns {string} LP model string
   */
  _buildModel(lockedPlayers, overrides = {}) {
    const n = this.players.length;
    const { salaryCap, roster, correlation, optimizer } = this.constraints;

    // Validate we have players
    if (n === 0) {
      throw new Error('No players provided for optimization');
    }

    // Create player index mapping
    const playerIndex = new Map();
    this.players.forEach((p, i) => {
      const key = this._getPlayerKey(p);
      playerIndex.set(key, i);
    });

    // Build model string
    let model = '';

    // ========================================================================
    // OBJECTIVE FUNCTION
    // Maximize projected points (expressed as minimize negative)
    // ========================================================================
    const useProjection = optimizer?.objective !== 'cashScore';
    
    model += 'Minimize\n obj: ';
    const objTerms = this.players.map((p, i) => {
      const score = useProjection 
        ? this._getPlayerProjection(p)  // NEW: Use projection
        : this._getPlayerScore(p);       // Legacy: Use cash score
      return `${(-score).toFixed(6)} x${i}`;
    });
    model += objTerms.join(' + ').replace(/\+ -/g, '- ');
    model += '\n\n';

    // ========================================================================
    // CONSTRAINTS
    // ========================================================================
    model += 'Subject To\n';

    // 1. FLOOR SAFETY CONSTRAINT (NEW!)
    // Ensures the lineup has a minimum floor for cash game safety
    if (useProjection) {
      const floorTerms = this.players.map((p, i) => {
        const floorPoints = this._getPlayerFloorPoints(p);
        return `${floorPoints.toFixed(4)} x${i}`;
      });
      
      // Calculate floor minimum - use override if provided (for relaxed constraints)
      const absoluteMin = overrides.floorMinimum ?? (optimizer?.floorPointsMinimum || 85);
      const floorMinimum = absoluteMin;
      
      model += ` floor_safety: ${floorTerms.join(' + ')} >= ${floorMinimum}\n`;
      console.log(`📊 Floor constraint: total floor points >= ${floorMinimum}`);
    }

    // 2. Salary constraint
    const salaryTerms = this.players.map((p, i) => 
      `${p.salary || 0} x${i}`
    );
    model += ` salary: ${salaryTerms.join(' + ')} <= ${salaryCap}\n`;

    // 3. Position constraints
    // QB: exactly 1
    const qbIndices = this._getPositionIndices('QB');
    if (qbIndices.length > 0) {
      model += ` qb_count: ${qbIndices.map(i => `x${i}`).join(' + ')} = 1\n`;
    }

    // DEF: exactly 1
    const defIndices = this._getDefenseIndices();
    if (defIndices.length > 0) {
      model += ` def_count: ${defIndices.map(i => `x${i}`).join(' + ')} = 1\n`;
    }

    // RB: 2-3
    const rbIndices = this._getPositionIndices('RB');
    if (rbIndices.length > 0) {
      model += ` rb_min: ${rbIndices.map(i => `x${i}`).join(' + ')} >= 2\n`;
      model += ` rb_max: ${rbIndices.map(i => `x${i}`).join(' + ')} <= 3\n`;
    }

    // WR: 3-4
    const wrIndices = this._getPositionIndices('WR');
    if (wrIndices.length > 0) {
      model += ` wr_min: ${wrIndices.map(i => `x${i}`).join(' + ')} >= 3\n`;
      model += ` wr_max: ${wrIndices.map(i => `x${i}`).join(' + ')} <= 4\n`;
    }

    // TE: 1-2
    const teIndices = this._getPositionIndices('TE');
    if (teIndices.length > 0) {
      model += ` te_min: ${teIndices.map(i => `x${i}`).join(' + ')} >= 1\n`;
      model += ` te_max: ${teIndices.map(i => `x${i}`).join(' + ')} <= 2\n`;
    }

    // Total: exactly 9
    model += ` total_count: ${this.players.map((_, i) => `x${i}`).join(' + ')} = ${roster.total}\n`;

    // 4. Team diversity (max players from same team)
    const teams = this._getUniqueTeams();
    teams.forEach((team, teamIdx) => {
      const teamIndices = this._getTeamIndices(team);
      if (teamIndices.length > correlation.maxSameTeam) {
        model += ` team_${teamIdx}: ${teamIndices.map(i => `x${i}`).join(' + ')} <= ${correlation.maxSameTeam}\n`;
      }
    });

    // 5. Minimum salary usage constraint
    // Ensures we use most of the salary cap (don't leave money on the table)
    // Can be skipped via overrides when relaxing constraints
    if (!overrides.skipMinSalary) {
      const minSalary = salaryCap - (this.constraints.maxSalaryRemaining || 5);
      model += ` min_salary: ${salaryTerms.join(' + ')} >= ${minSalary}\n`;
      console.log(`📊 Minimum salary constraint: total salary >= ${minSalary}`);
    } else {
      console.log(`📊 Minimum salary constraint: SKIPPED (relaxed)`);
    }

    // 6. Minimum high-salary players constraint
    // Ensures we include enough "studs" in the lineup
    // Can be skipped via overrides when relaxing constraints
    if (!overrides.skipHighSalary) {
      const highSalaryThreshold = this.constraints.highSalaryThreshold || 25;
      const minHighSalaryPlayers = this.constraints.minHighSalaryPlayers || 3;
      const highSalaryIndices = this.players
        .map((p, i) => ({ player: p, index: i }))
        .filter(({ player }) => (player.salary || 0) >= highSalaryThreshold)
        .map(({ index }) => index);
      
      if (highSalaryIndices.length >= minHighSalaryPlayers) {
        model += ` high_salary_min: ${highSalaryIndices.map(i => `x${i}`).join(' + ')} >= ${minHighSalaryPlayers}\n`;
        console.log(`📊 High salary constraint: at least ${minHighSalaryPlayers} players with salary >= $${highSalaryThreshold}`);
      } else {
        console.warn(`⚠️ Only ${highSalaryIndices.length} players with salary >= $${highSalaryThreshold}, cannot enforce minimum of ${minHighSalaryPlayers}`);
      }
    } else {
      console.log(`📊 High salary constraint: SKIPPED (relaxed)`);
    }

    // 7. Locked players
    lockedPlayers.forEach((lp, lockIdx) => {
      const idx = this._findPlayerIndex(lp);
      if (idx >= 0) {
        model += ` lock_${lockIdx}: x${idx} = 1\n`;
      }
    });

    // Bounds (all variables between 0 and 1)
    model += '\nBounds\n';
    this.players.forEach((_, i) => {
      model += ` 0 <= x${i} <= 1\n`;
    });

    // Binary variables
    model += '\nBinary\n';
    model += this.players.map((_, i) => `x${i}`).join(' ') + '\n';

    model += '\nEnd\n';

    return model;
  }

  // NOTE: QB stacking and offense vs DEF constraints have been intentionally removed.
  // See CashGameConfig.js correlation section for rationale.

  /**
   * Extract lineup from solver result
   * @param {Object} result - Solver result
   * @returns {Array} Selected players
   */
  _extractLineup(result) {
    const lineup = [];
    
    this.players.forEach((player, i) => {
      const varName = `x${i}`;
      const value = result.Columns?.[varName]?.Primal || 0;
      
      if (value > 0.5) {
        lineup.push(player);
      }
    });

    return lineup;
  }

  /**
   * Get unique player key (case-insensitive for matching)
   */
  _getPlayerKey(player) {
    const name = (player.playerName || player.player_name || '').toLowerCase();
    const team = (player.team || '').toUpperCase();
    const pos = (player.position || '').toUpperCase();
    return `${name}_${team}_${pos}`;
  }

  /**
   * Get locked player key (handles different formats, case-insensitive)
   */
  _getLockedPlayerKey(lockedPlayer) {
    const name = (lockedPlayer.name || lockedPlayer.playerName || lockedPlayer.player_name || '').toLowerCase();
    const team = (lockedPlayer.team || '').toUpperCase();
    const pos = (lockedPlayer.position || '').toUpperCase();
    return `${name}_${team}_${pos}`;
  }

  /**
   * Find player index by locked player spec
   */
  _findPlayerIndex(lockedPlayer) {
    const name = (lockedPlayer.name || lockedPlayer.playerName || lockedPlayer.player_name || '').toLowerCase();
    const team = lockedPlayer.team || '';
    const pos = lockedPlayer.position || '';

    return this.players.findIndex(p => {
      const pName = (p.playerName || p.player_name || '').toLowerCase();
      const pTeam = p.team || '';
      const pPos = p.position || '';
      
      return pName === name && 
             (!team || pTeam === team) && 
             (!pos || pPos === pos);
    });
  }

  /**
   * Get player score for optimization (legacy cash score)
   * @param {Object} player - Player object
   * @returns {number} Cash score
   */
  _getPlayerScore(player) {
    return player.cashScore || player.cash_score || 0;
  }

  /**
   * Get player projected points for optimization objective
   * @param {Object} player - Player object
   * @returns {number} Projected points
   */
  _getPlayerProjection(player) {
    return player.projection || player.projected_points || player.yahoo_projection || 0;
  }

  /**
   * Get player floor points for floor constraint
   * Floor points represent the worst-case expected performance
   * @param {Object} player - Player object
   * @returns {number} Floor points
   */
  _getPlayerFloorPoints(player) {
    // Try to get pre-calculated floor points
    if (player.floorPoints || player.floor_points) {
      return player.floorPoints || player.floor_points;
    }
    
    // Calculate from projection using position multiplier
    const projection = this._getPlayerProjection(player);
    if (projection <= 0) return 0;
    
    // Position-specific floor multipliers from config
    const multipliers = this.constraints.floor?.multipliers || {
      QB: 0.70,
      RB: 0.65,
      WR: 0.60,
      TE: 0.55,
      DEF: 0.50
    };
    
    const position = player.position || 'WR';
    const multiplier = multipliers[position] || 0.50;
    
    return projection * multiplier;
  }

  /**
   * Get indices of players at a position
   */
  _getPositionIndices(position) {
    return this.players
      .map((p, i) => ({ player: p, index: i }))
      .filter(({ player }) => player.position === position)
      .map(({ index }) => index);
  }

  /**
   * Get indices of defense players
   */
  _getDefenseIndices() {
    return this.players
      .map((p, i) => ({ player: p, index: i }))
      .filter(({ player }) => isDefensePosition(player.position))
      .map(({ index }) => index);
  }

  /**
   * Get indices of players on a team
   */
  _getTeamIndices(team) {
    return this.players
      .map((p, i) => ({ player: p, index: i }))
      .filter(({ player }) => player.team === team)
      .map(({ index }) => index);
  }

  /**
   * Get unique teams
   */
  _getUniqueTeams() {
    const teams = new Set();
    this.players.forEach(p => {
      if (p.team) teams.add(p.team);
    });
    return Array.from(teams);
  }
}

export default ILPOptimizer;


