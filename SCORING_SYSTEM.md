# DFS Optimizer Scoring System

## Overview

The scoring system evaluates players for cash game suitability. Cash games (50/50, Double-Up, H2H) require consistent, safe plays that hit their floor. This is fundamentally different from GPP (tournament) optimization which seeks upside.

## V2 Cash Score Formula

The new scoring formula incorporates role stability:

```
Cash Score = (40% × Floor Value) + 
             (25% × Role Stability) + 
             (25% × Value) + 
             (8% × Projection Floor) + 
             (2% × Matchup)
```

All components are normalized to 0-1 scale before weighting.

### Component Definitions

#### 1. Floor Value (40%)

**Definition**: Floor points per dollar of salary.

**Calculation**:
```javascript
floorValue = floorPoints / salary
```

**Why 40%**: This is the core safety metric. Players with high floor value provide consistent production relative to cost, which is essential for cash games.

#### 2. Role Stability (25%)

**Definition**: Consistency and security of the player's role.

**Calculation**:
```javascript
roleStabilityScore = combinedSnapFactor * volatilityAdjustment

where:
  combinedSnapFactor = (seasonSnap * 0.4) + (recentSnap * 0.6)
  volatilityAdjustment = 1 - (volatility * 0.15)
```

**Why 25%**: Stable roles are predictable. A player with 80%+ snap share is much safer than one with volatile 40-60% usage.

**Placeholders**: When snap data is unavailable:
- `snapPct`: defaults to 50% (neutral)
- `roleVolatility`: defaults to 0.5 (medium)

#### 3. Value (25%)

**Definition**: Projected points per dollar.

**Calculation**:
```javascript
value = projectedPoints / salary
```

**Why 25%**: Still important for cash games - we want players who outperform their salary, but not at the expense of floor.

#### 4. Projection Floor (8%)

**Definition**: True 5th percentile projection (bad game scenario).

**Calculation**:
```javascript
// Statistical floor
statisticalFloor = projection - (1.645 * stdDev)

// Blended with historical if available
projectionFloor = (statisticalFloor * 0.4) + (historicalMin * 0.6)
```

**Why 8%**: Provides additional downside protection beyond floor value. A player with a higher 5th percentile is safer.

#### 5. Matchup (2%)

**Definition**: Opponent rank vs position (1-32, lower is better).

**Calculation**:
```javascript
matchupScore = (32 - oppRank) / 31
```

**Why 2%**: Intentionally minimal. Matchups are noisy and should only break ties between otherwise similar players.

## Floor Points Calculation

Floor points estimate the player's worst-case production:

```javascript
function calculateFloorPoints(player) {
  const multiplier = FLOOR_MULTIPLIERS[position];  // QB: 0.70, RB: 0.65, etc.
  const projectionFloor = projection * multiplier;
  
  // Blend with historical minimum if available
  if (last4Min && last4Min < projection * 2) {
    return (projectionFloor * 0.70) + (last4Min * 0.30);
  }
  
  return projectionFloor;
}
```

### Position Floor Multipliers

| Position | Multiplier | Rationale |
|----------|------------|-----------|
| QB | 0.70 | Most consistent position |
| RB | 0.65 | Volume-dependent but consistent |
| WR | 0.60 | TD-dependent, more variance |
| TE | 0.55 | Low-volume, high variance |
| DEF | 0.50 | Least predictable |

## Cash Tier Classification

Players are categorized into tiers based on floor value:

| Tier | Floor Value | Description |
|------|-------------|-------------|
| LOCK | ≥ 0.28 | Top ~10%, elite cash plays |
| CORE | ≥ 0.20 | Top ~25%, solid cash options |
| FRINGE | ≥ 0.15 | Median, acceptable but risky |
| FADE | < 0.15 | Below median, avoid in cash |

## Legacy Scoring (Backwards Compatibility)

The legacy scoring system uses simpler weights:

```
Legacy Cash Score = (55% × Floor Value) + 
                   (43% × Value) + 
                   (2% × Opponent Rank)
```

This is maintained for backwards compatibility and can be accessed via:
```javascript
const legacyScore = calculator.calculateLegacyCashScore(player);
```

## Projection Uncertainty

The system models projection uncertainty using position-specific standard deviations:

| Position | Std Dev % | Notes |
|----------|-----------|-------|
| QB | 25% | Most predictable |
| RB | 35% | Game script dependent |
| WR | 40% | TD dependent |
| TE | 35% | Low volume |
| DEF | 45% | Least predictable |

Example:
- A WR projected for 12 points with 40% std dev
- Low estimate: 12 * (1 - 0.40) = 7.2
- High estimate: 12 * (1 + 0.40) = 16.8
- 5th percentile: 12 - (1.645 * 4.8) = 4.1

## Data Requirements

### Required Fields
- `projected_points` or `yahoo_projection`
- `salary`
- `position`

### Recommended Fields (for full scoring)
- `snap_pct_season` - Season snap percentage
- `snap_pct_last_3` - Recent snap percentage
- `last_4_min` - Minimum points in last 4 games
- `last_4_avg` - Average points in last 4 games
- `opp_rank_vs_pos` - Opponent rank vs position

### Placeholders Used When Data Missing
- `snapPct`: 50% (neutral)
- `roleVolatility`: 0.5 (medium)
- `targetShare`: 0 (not calculated)
- `touchShare`: 0 (not calculated)

## Recommendations

1. **Always use floor value as primary metric** - It's the best single indicator of cash viability
2. **Check role stability** - Volatile players are risky even with good projections
3. **Don't chase matchups** - The 2% weight reflects their limited predictive value
4. **Prefer LOCK/CORE tiers** - FRINGE players should be exceptions, not the rule
5. **Monitor snap counts** - Recent changes in usage are red flags





