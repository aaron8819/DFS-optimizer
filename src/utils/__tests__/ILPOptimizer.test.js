/**
 * Tests for ILPOptimizer and ConstraintValidator
 * 
 * Tests optimal lineup properties and constraint adherence
 */

import { ILPOptimizer } from '../../optimizer/ILPOptimizer.js';
import { ConstraintValidator } from '../../optimizer/ConstraintValidator.js';
import { CASH_GAME_CONFIG } from '../../config/CashGameConfig.js';

// Test player factory
function createTestPlayer(overrides = {}) {
  return {
    playerName: overrides.name || 'Test Player',
    player_name: overrides.name || 'Test Player',
    position: overrides.position || 'RB',
    team: overrides.team || 'TEST',
    opponent: overrides.opponent || 'OPP',
    salary: overrides.salary || 20,
    projection: overrides.projection || 10,
    projected_points: overrides.projection || 10,
    cashScore: overrides.cashScore || 50,
    cash_score: overrides.cashScore || 50,
    floorValue: overrides.floorValue || 0.2,
    floor_value: overrides.floorValue || 0.2,
    floorPoints: overrides.floorPoints || 6,
    floor_points: overrides.floorPoints || 6,
    value: overrides.value || 0.5,
    cashTier: overrides.cashTier || 'CORE',
    cash_tier: overrides.cashTier || 'CORE',
    roleStabilityScore: overrides.roleStability || 0.7,
    isActive: true,
    ...overrides
  };
}

// Create a minimal valid player pool
function createMinimalPlayerPool() {
  return [
    // QBs
    createTestPlayer({ name: 'QB1', position: 'QB', team: 'T1', salary: 30, projection: 20, cashScore: 90 }),
    createTestPlayer({ name: 'QB2', position: 'QB', team: 'T2', salary: 25, projection: 18, cashScore: 80 }),
    
    // RBs
    createTestPlayer({ name: 'RB1', position: 'RB', team: 'T1', salary: 35, projection: 18, cashScore: 85 }),
    createTestPlayer({ name: 'RB2', position: 'RB', team: 'T2', salary: 30, projection: 15, cashScore: 75 }),
    createTestPlayer({ name: 'RB3', position: 'RB', team: 'T3', salary: 20, projection: 12, cashScore: 65 }),
    createTestPlayer({ name: 'RB4', position: 'RB', team: 'T4', salary: 15, projection: 10, cashScore: 55 }),
    
    // WRs
    createTestPlayer({ name: 'WR1', position: 'WR', team: 'T1', salary: 30, projection: 16, cashScore: 82 }),
    createTestPlayer({ name: 'WR2', position: 'WR', team: 'T2', salary: 25, projection: 14, cashScore: 72 }),
    createTestPlayer({ name: 'WR3', position: 'WR', team: 'T3', salary: 20, projection: 12, cashScore: 62 }),
    createTestPlayer({ name: 'WR4', position: 'WR', team: 'T4', salary: 15, projection: 10, cashScore: 52 }),
    createTestPlayer({ name: 'WR5', position: 'WR', team: 'T5', salary: 10, projection: 8, cashScore: 42 }),
    
    // TEs
    createTestPlayer({ name: 'TE1', position: 'TE', team: 'T1', salary: 25, projection: 12, cashScore: 70 }),
    createTestPlayer({ name: 'TE2', position: 'TE', team: 'T2', salary: 15, projection: 8, cashScore: 55 }),
    
    // DEFs
    createTestPlayer({ name: 'DEF1', position: 'DEF', team: 'T6', opponent: 'T7', salary: 10, projection: 8, cashScore: 60 }),
    createTestPlayer({ name: 'DEF2', position: 'DEF', team: 'T7', opponent: 'T6', salary: 8, projection: 6, cashScore: 50 })
  ];
}

describe('ILPOptimizer', () => {
  describe('lineup generation', () => {
    test('generates a valid 9-player lineup', async () => {
      const players = createMinimalPlayerPool();
      const optimizer = new ILPOptimizer(players);
      const lineup = await optimizer.optimize();

      expect(lineup).not.toBeNull();
      expect(lineup.length).toBe(9);
    });

    test('respects salary cap', async () => {
      const players = createMinimalPlayerPool();
      const optimizer = new ILPOptimizer(players);
      const lineup = await optimizer.optimize();

      const totalSalary = lineup.reduce((sum, p) => sum + p.salary, 0);
      expect(totalSalary).toBeLessThanOrEqual(CASH_GAME_CONFIG.salaryCap);
    });

    test('includes correct position counts', async () => {
      const players = createMinimalPlayerPool();
      const optimizer = new ILPOptimizer(players);
      const lineup = await optimizer.optimize();

      const counts = {
        QB: lineup.filter(p => p.position === 'QB').length,
        RB: lineup.filter(p => p.position === 'RB').length,
        WR: lineup.filter(p => p.position === 'WR').length,
        TE: lineup.filter(p => p.position === 'TE').length,
        DEF: lineup.filter(p => p.position === 'DEF' || p.position === 'DST').length
      };

      expect(counts.QB).toBe(1);
      expect(counts.DEF).toBe(1);
      expect(counts.RB).toBeGreaterThanOrEqual(2);
      expect(counts.RB).toBeLessThanOrEqual(3);
      expect(counts.WR).toBeGreaterThanOrEqual(3);
      expect(counts.WR).toBeLessThanOrEqual(4);
      expect(counts.TE).toBeGreaterThanOrEqual(1);
      expect(counts.TE).toBeLessThanOrEqual(2);
    });

    test('passes constraint validation', async () => {
      const players = createMinimalPlayerPool();
      const optimizer = new ILPOptimizer(players);
      const lineup = await optimizer.optimize();

      const validator = new ConstraintValidator();
      const validation = validator.validateLineup(lineup);

      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    });

    test('handles locked players correctly', async () => {
      const players = createMinimalPlayerPool();
      const lockedPlayer = { name: 'RB3', position: 'RB', team: 'T3' };
      
      const optimizer = new ILPOptimizer(players);
      const lineup = await optimizer.optimize([lockedPlayer]);

      expect(lineup).not.toBeNull();
      const hasLockedPlayer = lineup.some(p => 
        (p.playerName === 'RB3' || p.player_name === 'RB3') && 
        p.position === 'RB'
      );
      expect(hasLockedPlayer).toBe(true);
    });
  });

  describe('optimization quality', () => {
    test('maximizes cash score', async () => {
      const players = createMinimalPlayerPool();
      const optimizer = new ILPOptimizer(players);
      const lineup = await optimizer.optimize();

      // Check that QB1 (highest QB cash score) is selected
      const qb = lineup.find(p => p.position === 'QB');
      expect(qb.playerName || qb.player_name).toBe('QB1');
    });
  });
});

describe('ConstraintValidator', () => {
  describe('validation', () => {
    test('validates correct lineup', async () => {
      const players = createMinimalPlayerPool();
      const optimizer = new ILPOptimizer(players);
      const lineup = await optimizer.optimize();

      const validator = new ConstraintValidator();
      const result = validator.validateLineup(lineup);

      expect(result.valid).toBe(true);
    });

    test('catches salary cap violation', () => {
      const lineup = [
        createTestPlayer({ name: 'P1', position: 'QB', salary: 50 }),
        createTestPlayer({ name: 'P2', position: 'RB', salary: 50 }),
        createTestPlayer({ name: 'P3', position: 'RB', salary: 50 }),
        createTestPlayer({ name: 'P4', position: 'WR', salary: 30 }),
        createTestPlayer({ name: 'P5', position: 'WR', salary: 30 }),
        createTestPlayer({ name: 'P6', position: 'WR', salary: 30 }),
        createTestPlayer({ name: 'P7', position: 'TE', salary: 30 }),
        createTestPlayer({ name: 'P8', position: 'RB', salary: 30 }),
        createTestPlayer({ name: 'P9', position: 'DEF', salary: 10 })
      ];

      const validator = new ConstraintValidator();
      const result = validator.validateLineup(lineup);

      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.type === 'SALARY')).toBe(true);
    });

    test('catches missing QB', () => {
      const lineup = [
        createTestPlayer({ name: 'P1', position: 'RB', salary: 20 }),
        createTestPlayer({ name: 'P2', position: 'RB', salary: 20 }),
        createTestPlayer({ name: 'P3', position: 'RB', salary: 20 }),
        createTestPlayer({ name: 'P4', position: 'WR', salary: 20 }),
        createTestPlayer({ name: 'P5', position: 'WR', salary: 20 }),
        createTestPlayer({ name: 'P6', position: 'WR', salary: 20 }),
        createTestPlayer({ name: 'P7', position: 'WR', salary: 20 }),
        createTestPlayer({ name: 'P8', position: 'TE', salary: 20 }),
        createTestPlayer({ name: 'P9', position: 'DEF', salary: 10 })
      ];

      const validator = new ConstraintValidator();
      const result = validator.validateLineup(lineup);

      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.type === 'POSITION' && e.message.includes('QB'))).toBe(true);
    });

    test('catches team diversity violation', () => {
      const lineup = [
        createTestPlayer({ name: 'P1', position: 'QB', team: 'T1', salary: 25 }),
        createTestPlayer({ name: 'P2', position: 'RB', team: 'T1', salary: 25 }),
        createTestPlayer({ name: 'P3', position: 'RB', team: 'T1', salary: 20 }),
        createTestPlayer({ name: 'P4', position: 'WR', team: 'T1', salary: 20 }),
        createTestPlayer({ name: 'P5', position: 'WR', team: 'T2', salary: 20 }),
        createTestPlayer({ name: 'P6', position: 'WR', team: 'T3', salary: 20 }),
        createTestPlayer({ name: 'P7', position: 'TE', team: 'T4', salary: 20 }),
        createTestPlayer({ name: 'P8', position: 'RB', team: 'T5', salary: 20 }),
        createTestPlayer({ name: 'P9', position: 'DEF', team: 'T6', salary: 10 })
      ];

      const validator = new ConstraintValidator();
      const result = validator.validateLineup(lineup);

      expect(result.valid).toBe(false);
      expect(result.errors.some(e => e.type === 'TEAM_DIVERSITY')).toBe(true);
    });
  });

  describe('warnings', () => {
    test('warns about unused salary', () => {
      // Create a lineup that leaves too much salary
      // Distribute across multiple teams to avoid team diversity constraint (max 3 from same team)
      const lineup = [
        createTestPlayer({ name: 'P1', position: 'QB', salary: 15, team: 'TEAM1' }),
        createTestPlayer({ name: 'P2', position: 'RB', salary: 15, team: 'TEAM1' }),
        createTestPlayer({ name: 'P3', position: 'RB', salary: 15, team: 'TEAM2' }),
        createTestPlayer({ name: 'P4', position: 'WR', salary: 15, team: 'TEAM2' }),
        createTestPlayer({ name: 'P5', position: 'WR', salary: 15, team: 'TEAM3' }),
        createTestPlayer({ name: 'P6', position: 'WR', salary: 15, team: 'TEAM3' }),
        createTestPlayer({ name: 'P7', position: 'TE', salary: 15, team: 'TEAM4' }),
        createTestPlayer({ name: 'P8', position: 'RB', salary: 15, team: 'TEAM5' }),
        createTestPlayer({ name: 'P9', position: 'DEF', salary: 10, team: 'TEAM6' })
      ];
      // Total: $130, remaining: $70

      const validator = new ConstraintValidator();
      const result = validator.validateLineup(lineup);

      // Should be valid but with warnings
      expect(result.valid).toBe(true);
      expect(result.warnings.some(w => w.type === 'SALARY_UNUSED')).toBe(true);
    });
  });
});
