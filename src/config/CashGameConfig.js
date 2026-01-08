/**
 * Centralized Configuration for Cash Game Optimization
 * 
 * This is the SINGLE SOURCE OF TRUTH for all cash-game constants, weights, and thresholds.
 * All optimizer components should import from this file rather than defining their own constants.
 * 
 * Configuration is organized into logical sections:
 * - Salary constraints
 * - Roster structure (Yahoo NFL specific)
 * - Correlation constraints
 * - Cash scoring weights
 * - Floor calculation parameters
 * - Role stability parameters
 * - Filtering thresholds
 * - Tier thresholds
 * - Enhanced metrics (tie-breakers)
 * - Optimizer settings
 */

export const CASH_GAME_CONFIG = {
  // ============================================================================
  // SALARY CONSTRAINTS
  // ============================================================================
  salaryCap: 200,
  maxSalaryRemaining: 5,       // Never leave more than $5 on the table
  highSalaryThreshold: 25,     // Players above this are considered "studs"
  minHighSalaryPlayers: 2,     // Minimum number of high-salary players in lineup

  // ============================================================================
  // ROSTER STRUCTURE (Yahoo NFL)
  // ============================================================================
  roster: {
    QB: { min: 1, max: 1 },
    RB: { min: 2, max: 3 },      // 2 required RB slots + potential FLEX
    WR: { min: 3, max: 4 },      // 3 required WR slots + potential FLEX
    TE: { min: 1, max: 2 },      // 1 required TE slot + potential FLEX
    DEF: { min: 1, max: 1 },     // Also accepts DST and D/ST
    FLEX: { positions: ['RB', 'WR', 'TE'] },
    total: 9
  },

  // ============================================================================
  // CORRELATION CONSTRAINTS (Cash-specific)
  // ============================================================================
  correlation: {
    maxSameTeam: 3               // Maximum players from same team
    // NOTE: QB stacking and offense vs DEF constraints have been REMOVED.
    // 
    // QB Stacking: For cash games, QB stacks actually REDUCE variance since
    // the QB and pass catchers are positively correlated. If the game is 
    // high-scoring, both benefit. This is desirable for cash.
    //
    // Offense vs DEF: This constraint is overly restrictive. A good RB can
    // still score 15+ points against a top defense, and the correlation
    // isn't as negative as commonly believed.
  },

  // ============================================================================
  // CASH SCORING WEIGHTS (must sum to 100)
  // 
  // New weights incorporating role stability:
  // - floorValue (40%): Floor per dollar - core safety metric
  // - roleStability (25%): Snap %, role consistency
  // - value (25%): Projection per dollar
  // - projectionFloor (8%): True 5th percentile floor
  // - matchup (2%): Tie-breaker only
  // ============================================================================
  cashScoreWeights: {
    floorValue: 40,        // Floor per dollar - core safety metric
    roleStability: 25,     // Snap %, role consistency
    value: 25,             // Projection per dollar
    projectionFloor: 8,    // True 5th percentile floor
    matchup: 2             // Tie-breaker only
  },

  // Legacy weights for backwards compatibility
  legacyCashScoreWeights: {
    floorValue: 55,
    value: 43,
    oppRank: 2
  },

  // ============================================================================
  // FLOOR CALCULATION PARAMETERS
  // ============================================================================
  floor: {
    // Position-specific floor multipliers (applied to projection)
    multipliers: {
      QB: 0.70,
      RB: 0.65,
      WR: 0.60,
      TE: 0.55,
      DEF: 0.50,
      DST: 0.50,
      'D/ST': 0.50
    },
    // Blending weights for projection vs historical floor
    blend: {
      projectionWeight: 0.70,
      historicalWeight: 0.30
    },
    // If historical floor >= 2x projection, consider it outdated
    outdatedThreshold: 2.0,
    // Below this projection, use projection-only floor (player likely not starting)
    nonStarterThreshold: 3.0
  },

  // ============================================================================
  // ROLE STABILITY PARAMETERS
  //
  // NOTE: Some of these metrics require snap count granularity that may not be
  // available in all data feeds. When data is unavailable, PENALTY values
  // are used instead of neutral placeholders (see DataEnricher for implementation).
  //
  // Penalties when data unavailable (penalize unknown players):
  // - snapStability: defaults to 0.25 (low - unknown role is risky)
  // - roleVolatility: defaults to 0.70 (high - assume volatile if unknown)
  // - targetShare/touchShare: calculated from available stats or defaults to 0
  // ============================================================================
  roleStability: {
    minSnapPctForCash: 40,      // Minimum snap % for cash consideration
    optimalSnapPct: 80,         // Snap % considered "stable"
    volatilityPenalty: 0.15,    // Per-point penalty for high volatility
    recentWeeksWeight: 0.6,     // Weight for last-3 vs season snap %
    seasonWeeksWeight: 0.4,

    // Missing data handling
    returningStarterThreshold: 10,  // 10+ pts projection = likely returning starter
    missingDataPenalties: {
      // Players with missing snap/usage data below returningStarterThreshold
      snapStability: 0.25,          // Low - unknown role is risky
      roleVolatility: 0.70,         // High - assume volatile if unknown
      consistency: 0.60             // Moderate - assume mediocre consistency
    },
    missingDataNeutral: {
      // Players ABOVE returningStarterThreshold (returning starters)
      snapStability: 0.50,          // Neutral - benefit of doubt
      roleVolatility: 0.30,         // Low - assume stable role
      consistency: 0.60             // Moderate baseline
    },

    // Minimum weeks of data for volatility calculation
    minWeeksForVolatility: 3,       // Need at least 3 weeks for std dev

    // Trend thresholds
    hotStreakThreshold: 3,          // 3+ games above avg = hot streak
    coldStreakThreshold: 3,         // 3+ games below avg = cold streak

    // Trend boost caps
    maxTrendBoost: 0.10,            // Max ±10% from trends
    maxSnapTrendBoost: 0.10,        // Max +10% from snap trend (emerging)
    maxSnapTrendPenalty: -0.15      // Max -15% from snap trend (declining)
  },

  // ============================================================================
  // RED ZONE USAGE PARAMETERS
  //
  // Red zone opportunity is a leading indicator of consistent TD scoring.
  // Players with elite RZ usage get small floor boosts.
  // ============================================================================
  redZone: {
    // RZ opportunities per game thresholds
    eliteThreshold: 3.0,            // 3+ RZ touches/game = elite usage (+3% floor)
    goodThreshold: 2.0,             // 2+ RZ touches/game = good usage (+2% floor)
    teTargetThreshold: 0.5,         // 0.5+ RZ targets/game for TE (+1% floor)

    // Floor multiplier boosts
    eliteBoost: 0.03,               // +3% floor multiplier
    goodBoost: 0.02,                // +2% floor multiplier
    teTargetBoost: 0.01,            // +1% floor multiplier for TE targets

    // Role stability boost (separate from floor boost)
    maxRoleStabilityBoost: 0.05,    // Max +5% role stability from RZ usage
    rzOpportunitiesForMaxBoost: 60  // 60 RZ opportunities = max 5% boost
  },

  // ============================================================================
  // FILTERING THRESHOLDS
  // ============================================================================
  filtering: {
    minProjection: 2.0,         // Minimum projection to be considered
    minFloorValue: 0.06,        // Minimum floor value for cash
    minSafetyScore: 0.18,       // Minimum safety score for cash
    projectionFloorRatio: 0.5   // projection_floor must be >= 50% of projection
  },

  // ============================================================================
  // TIER THRESHOLDS (based on floor_value)
  // 
  // These thresholds categorize players for cash game viability:
  // - LOCK: Top ~10% - elite cash plays
  // - CORE: Top ~25% - solid cash game options
  // - FRINGE: Median - acceptable but not ideal
  // - FADE: Below fringe - avoid in cash
  // ============================================================================
  tiers: {
    lock: 0.28,    // Top ~10%
    core: 0.20,    // Top ~25%
    fringe: 0.15   // Median/acceptable
  },

  // ============================================================================
  // GAME SCRIPT ADJUSTMENTS (Floor Multiplier Boosts)
  // 
  // These adjust FLOOR MULTIPLIERS based on Vegas data.
  // Projections are left unchanged (Fantasy Pros already incorporates Vegas).
  // The logic: game script affects variance/consistency, not expected value.
  // 
  // KEY CHANGE: Uses TEAM_TOTAL (implied points for that team) instead of
  // game_total for more precise adjustments. DEF uses opponent's implied total.
  // ============================================================================
  gameScript: {
    // RB boost when team is favored (positive spread = will run clock, safer touches)
    rbFavoredBoost: {
      enabled: true,
      spreadThreshold: 3,           // Only apply if spread > 3
      maxSpread: 10,                // Cap spread effect at 10
      floorMultiplierBoost: 0.08    // Up to +8% floor multiplier (0.65 → 0.70)
    },
    
    // Passing game boost when team is underdog (negative spread = must throw, more passing volume)
    passingUnderdogBoost: {
      enabled: true,
      positions: ['QB', 'WR', 'TE'],
      spreadThreshold: -3,          // Only apply if spread < -3
      maxSpread: -10,               // Cap at -10
      floorMultiplierBoost: 0.05    // Up to +5% floor multiplier
    },
    
    // Team total boost for SKILL POSITIONS (uses team_total, not game_total)
    // Higher team implied total = more scoring opportunity for that offense
    teamTotalBoost: {
      enabled: true,
      positions: ['QB', 'RB', 'WR', 'TE'],  // Skill positions only
      baseline: 22.5,               // Average team total (half of ~45 game total)
      maxTotal: 28,                 // Elite offense week (KC, MIA, etc.)
      minTotal: 17,                 // Struggling offense week
      floorMultiplierBoost: 0.05    // ±5% floor multiplier based on team total
    },
    
    // Defense boost based on OPPONENT's implied total
    // Lower opponent total = better defensive matchup
    defenseOpponentBoost: {
      enabled: true,
      positions: ['DEF', 'DST', 'D/ST'],
      baseline: 22.5,               // Average opponent total
      lowOpponentTotal: 18,         // Great matchup (weak offense)
      highOpponentTotal: 27,        // Bad matchup (elite offense)
      floorMultiplierBoost: 0.08    // ±8% (DEF is volatile, bigger swing)
    }
  },

  // ============================================================================
  // GAME ENVIRONMENT SCORE
  // 
  // Composite score (0-100) combining multiple contextual factors:
  // - Team total (offensive volume/opportunity)
  // - Spread (game script favorability) 
  // - Matchup rank (defensive difficulty)
  // 
  // Used for: UI display, filtering, tie-breaking, validation warnings
  // ============================================================================
  gameEnvironment: {
    enabled: true,
    weights: {
      teamTotal: 0.40,              // 40% - offensive opportunity
      gameScript: 0.35,             // 35% - game script fit for position
      matchup: 0.25                 // 25% - matchup quality
    },
    // Team total scaling
    teamTotalRange: {
      min: 17,                      // 0% score
      max: 28                       // 100% score
    },
    // Spread scaling (position-specific in code)
    spreadRange: {
      min: -10,                     // Full underdog
      max: 10                       // Full favorite
    },
    // Thresholds for UI/filtering
    thresholds: {
      elite: 75,                    // Excellent game environment
      good: 60,                     // Above average
      neutral: 45,                  // Average
      poor: 30                      // Below average / caution
    }
  },

  // ============================================================================
  // ENHANCED METRICS (Tie-breakers only)
  // 
  // These metrics should NOT be primary drivers of selection.
  // They provide small adjustments for breaking ties between similar players.
  // ============================================================================
  enhancedMetrics: {
    // Game total boost: slight preference for higher-scoring games
    gameTotalBoost: {
      min: 0.97,      // Minimum boost (low game total)
      max: 1.03,      // Maximum boost (high game total)
      minTotal: 40,   // Game total for minimum boost
      maxTotal: 52    // Game total for maximum boost
    },
    // Matchup boost: very small influence
    matchupBoost: {
      maxWeight: 0.05  // 5% max influence
    },
    // Recent form boost: only for players with stable roles
    recentFormBoost: {
      maxBoost: 1.03,
      minUsage: 0.6,        // Minimum snap % to apply boost
      minFloorValue: 0.15   // Minimum floor value to apply boost
    }
  },

  // ============================================================================
  // OPTIMIZER SETTINGS
  // ============================================================================
  optimizer: {
    ilpTimeoutMs: 10000,              // Max solve time for ILP
    
    // ========================================================================
    // ILP OBJECTIVE FUNCTION SETTINGS
    // 
    // The optimizer maximizes projected points subject to a floor constraint.
    // This is more theoretically sound than maximizing a composite "cash score":
    // - Objective: Maximize Σ projected_points[i] × x[i]
    // - Constraint: Σ floor_points[i] × x[i] >= floorPointsMinimum
    // ========================================================================
    objective: 'projection',          // 'projection' (recommended) or 'cashScore' (legacy)
    
    // Minimum total floor points for the lineup (absolute threshold)
    // Typical cash lines are 110-130 points, so floor should be ~70-85
    floorPointsMinimum: 70,
    
    // Alternative: Floor must be at least this ratio of total projection
    // E.g., 0.65 means floor >= 65% of projection
    // Set to 0 to use only floorPointsMinimum
    floorToProjectionRatio: 0.65,
    
    // Minimum floor value (floor_points / salary) for a player to be considered
    // Players below this threshold are excluded from the optimization
    // Set to 0 to disable this filter
    minPlayerFloorValue: 0.05,
    
    // Exclude FADE tier players from optimization
    excludeFadeTier: true,
    
    // Fallback to greedy if ILP fails
    fallbackToGreedy: true,
    
    // Greedy optimizer settings
    greedySalaryOptimizationRounds: 10
  },

  // ============================================================================
  // PROJECTION UNCERTAINTY PARAMETERS
  // 
  // Used to estimate projection confidence intervals.
  // NOTE: Proper uncertainty modeling requires historical projection accuracy
  // data which may not be available. These are heuristic-based estimates.
  // ============================================================================
  projectionUncertainty: {
    // Standard deviation as % of projection by position
    stdDevPct: {
      QB: 0.25,   // QBs are relatively consistent
      RB: 0.35,   // RBs have high variance (game script dependent)
      WR: 0.40,   // WRs have highest variance (TD dependent)
      TE: 0.35,   // TEs similar to RBs
      DEF: 0.45,  // Defenses are least predictable
      DST: 0.45,
      'D/ST': 0.45
    },
    // Percentile for floor calculation (5th percentile = 1.645 std devs)
    floorPercentile: 0.05,
    zScoreForFloor: 1.645
  },

  // ============================================================================
  // UNCERTAINTY ADJUSTMENTS
  // 
  // Dynamic adjustments to projection uncertainty based on matchup and role.
  // These are INDEPENDENT of floor_points adjustments (no double-counting).
  // 
  // Purpose: Widen/narrow the confidence interval around projections.
  // - Tough matchups = harder to predict = wider variance
  // - Volatile roles = less predictable = wider variance
  // 
  // NOTE: Game total is intentionally NOT included here since team_total
  // already adjusts floor_points via gameScript config.
  // ============================================================================
  uncertaintyAdjustments: {
    enabled: true,
    
    // Opponent matchup adjustment
    // Tough defenses (top-5) create more variance in outcomes
    // Easy matchups (bottom-5) are more predictable
    opponentMatchup: {
      enabled: true,
      // Top-5 defense = +15% variance (harder to predict)
      toughMatchupThreshold: 5,
      toughMatchupMultiplier: 1.15,
      // Bottom-5 defense = -10% variance (more predictable)
      easyMatchupThreshold: 28,
      easyMatchupMultiplier: 0.90
    },
    
    // Role volatility adjustment
    // Players with inconsistent usage have wider outcome ranges
    roleVolatility: {
      enabled: true,
      // Multiplier = 1 + (volatility × maxBoost)
      // e.g., volatility 0.8 × 0.20 = +16% variance
      maxBoost: 0.20
    }
  }
};

/**
 * Get floor multiplier for a position
 * @param {string} position - Player position
 * @returns {number} Floor multiplier
 */
export const getFloorMultiplier = (position) => {
  if (!position) return 0.50;
  return CASH_GAME_CONFIG.floor.multipliers[position] || 0.50;
};

/**
 * Get tier thresholds, optionally position-specific
 * @param {string} position - Optional position for position-specific thresholds
 * @returns {Object} Tier thresholds { lock, core, fringe }
 */
export const getTierThresholds = (position = null) => {
  // Currently using uniform thresholds
  // Position-specific thresholds can be added here when data supports it
  return CASH_GAME_CONFIG.tiers;
};

/**
 * Determine cash tier based on floor value
 * @param {number} floorValue - Floor points per dollar
 * @param {string} position - Optional position
 * @returns {string} Tier: 'LOCK', 'CORE', 'FRINGE', or 'FADE'
 */
export const determineTier = (floorValue, position = null) => {
  const thresholds = getTierThresholds(position);
  if (floorValue >= thresholds.lock) return 'LOCK';
  if (floorValue >= thresholds.core) return 'CORE';
  if (floorValue >= thresholds.fringe) return 'FRINGE';
  return 'FADE';
};

/**
 * Check if a position is a defense position
 * @param {string} position - Position to check
 * @returns {boolean} True if defense
 */
export const isDefensePosition = (position) => {
  return position === 'DEF' || position === 'DST' || position === 'D/ST';
};

/**
 * Normalize position name (especially for defense)
 * @param {string} position - Position to normalize
 * @returns {string} Normalized position
 */
export const normalizePosition = (position) => {
  if (isDefensePosition(position)) return 'DEF';
  return position;
};

/**
 * Get uncertainty standard deviation for a position
 * @param {string} position - Player position
 * @returns {number} Standard deviation as percentage of projection
 */
export const getProjectionUncertainty = (position) => {
  const normalized = normalizePosition(position);
  return CASH_GAME_CONFIG.projectionUncertainty.stdDevPct[normalized] || 0.40;
};

export default CASH_GAME_CONFIG;


