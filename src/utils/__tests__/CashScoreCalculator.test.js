/**
 * Tests for CashScoreCalculator
 * 
 * Tests the new scoring formula with role stability
 */

import { CashScoreCalculator } from '../../scoring/CashScoreCalculator.js';
import { CASH_GAME_CONFIG } from '../../config/CashGameConfig.js';

// Test player factory
function createTestPlayer(overrides = {}) {
  return {
    player_name: overrides.name || 'Test Player',
    position: overrides.position || 'RB',
    team: overrides.team || 'TEST',
    salary: overrides.salary || 20,
    projected_points: overrides.projection || 10,
    floor_points: overrides.floorPoints || 6,
    floor_value: overrides.floorValue || 0.3,
    value: overrides.value || 0.5,
    roleStabilityScore: overrides.roleStability || 0.7,
    opp_rank_vs_pos: overrides.matchupRank || 16,
    projectionFloor: overrides.projectionFloor || 5,
    ...overrides
  };
}

describe('CashScoreCalculator', () => {
  describe('score calculation', () => {
    test('calculates cash score in valid range', () => {
      const players = [
        createTestPlayer({ name: 'P1', floorValue: 0.1, value: 0.3 }),
        createTestPlayer({ name: 'P2', floorValue: 0.2, value: 0.4 }),
        createTestPlayer({ name: 'P3', floorValue: 0.3, value: 0.5 })
      ];

      const calculator = new CashScoreCalculator(players);
      
      players.forEach(player => {
        const score = calculator.calculateCashScore(player);
        expect(score).toBeGreaterThanOrEqual(0);
        expect(score).toBeLessThanOrEqual(100);
      });
    });

    test('higher floor value produces higher score', () => {
      const players = [
        createTestPlayer({ name: 'Low', floorValue: 0.1, value: 0.3, roleStability: 0.5 }),
        createTestPlayer({ name: 'High', floorValue: 0.4, value: 0.3, roleStability: 0.5 })
      ];

      const calculator = new CashScoreCalculator(players);
      
      const lowScore = calculator.calculateCashScore(players[0]);
      const highScore = calculator.calculateCashScore(players[1]);

      expect(highScore).toBeGreaterThan(lowScore);
    });

    test('higher role stability produces higher score', () => {
      const players = [
        createTestPlayer({ name: 'Volatile', floorValue: 0.2, value: 0.4, roleStability: 0.3 }),
        createTestPlayer({ name: 'Stable', floorValue: 0.2, value: 0.4, roleStability: 0.9 })
      ];

      const calculator = new CashScoreCalculator(players);
      
      const volatileScore = calculator.calculateCashScore(players[0]);
      const stableScore = calculator.calculateCashScore(players[1]);

      expect(stableScore).toBeGreaterThan(volatileScore);
    });

    test('better matchup produces higher score', () => {
      const players = [
        createTestPlayer({ name: 'Bad', floorValue: 0.2, value: 0.4, matchupRank: 30 }),
        createTestPlayer({ name: 'Good', floorValue: 0.2, value: 0.4, matchupRank: 5 })
      ];

      const calculator = new CashScoreCalculator(players);
      
      const badMatchupScore = calculator.calculateCashScore(players[0]);
      const goodMatchupScore = calculator.calculateCashScore(players[1]);

      expect(goodMatchupScore).toBeGreaterThan(badMatchupScore);
    });
  });

  describe('weight verification', () => {
    test('weights sum to 100', () => {
      const weights = CASH_GAME_CONFIG.cashScoreWeights;
      const sum = weights.floorValue + weights.roleStability + weights.value + 
                  weights.projectionFloor + weights.matchup;
      expect(sum).toBe(100);
    });

    test('floor value has highest weight', () => {
      const weights = CASH_GAME_CONFIG.cashScoreWeights;
      expect(weights.floorValue).toBeGreaterThan(weights.roleStability);
      expect(weights.floorValue).toBeGreaterThan(weights.value);
      expect(weights.floorValue).toBeGreaterThan(weights.projectionFloor);
      expect(weights.floorValue).toBeGreaterThan(weights.matchup);
    });

    test('matchup is minimal tie-breaker', () => {
      const weights = CASH_GAME_CONFIG.cashScoreWeights;
      expect(weights.matchup).toBeLessThanOrEqual(5);
    });
  });

  describe('batch calculation', () => {
    test('calculates scores for all players', () => {
      const players = [
        createTestPlayer({ name: 'P1', floorValue: 0.1 }),
        createTestPlayer({ name: 'P2', floorValue: 0.2 }),
        createTestPlayer({ name: 'P3', floorValue: 0.3 })
      ];

      const calculator = new CashScoreCalculator(players);
      const scored = calculator.calculateBatchScores(players);

      expect(scored.length).toBe(3);
      scored.forEach(player => {
        expect(player.cash_score).toBeDefined();
        expect(player.cash_score).toBeGreaterThanOrEqual(0);
      });
    });
  });

  describe('tier determination', () => {
    test('determines correct tiers', () => {
      // Tier is determined by floorValue = floorPoints / salary
      // With salary=20:
      // LOCK (>= 0.28): floorPoints = 6 → floorValue = 0.30
      // CORE (>= 0.20): floorPoints = 4.4 → floorValue = 0.22
      // FRINGE (>= 0.15): floorPoints = 3.2 → floorValue = 0.16
      // FADE (< 0.15): floorPoints = 2 → floorValue = 0.10
      const players = [
        createTestPlayer({ name: 'Lock', floorPoints: 6, salary: 20 }),     // floorValue = 0.30 → LOCK
        createTestPlayer({ name: 'Core', floorPoints: 4.4, salary: 20 }),   // floorValue = 0.22 → CORE
        createTestPlayer({ name: 'Fringe', floorPoints: 3.2, salary: 20 }), // floorValue = 0.16 → FRINGE
        createTestPlayer({ name: 'Fade', floorPoints: 2, salary: 20 })      // floorValue = 0.10 → FADE
      ];

      const calculator = new CashScoreCalculator(players);
      const scored = calculator.calculateBatchScores(players);

      expect(scored.find(p => p.player_name === 'Lock').cash_tier).toBe('LOCK');
      expect(scored.find(p => p.player_name === 'Core').cash_tier).toBe('CORE');
      expect(scored.find(p => p.player_name === 'Fringe').cash_tier).toBe('FRINGE');
      expect(scored.find(p => p.player_name === 'Fade').cash_tier).toBe('FADE');
    });
  });

  describe('legacy compatibility', () => {
    test('calculates legacy cash score', () => {
      const players = [
        createTestPlayer({ name: 'P1', floorValue: 0.2, value: 0.4 })
      ];

      const calculator = new CashScoreCalculator(players);
      const legacyScore = calculator.calculateLegacyCashScore(players[0]);

      expect(legacyScore).toBeGreaterThanOrEqual(0);
    });
  });
});


