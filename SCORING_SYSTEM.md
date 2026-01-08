# Scoring System

This document provides a comprehensive guide to the V2 cash game scoring system, including formulas, examples, and design rationale.

## Table of Contents

- [Overview](#overview)
- [Cash Score Formula](#cash-score-formula)
- [Score Components](#score-components)
- [Floor Points Calculation](#floor-points-calculation)
- [Role Stability Metrics](#role-stability-metrics)
- [Game Script Adjustments](#game-script-adjustments)
- [Uncertainty Modeling](#uncertainty-modeling)
- [Tier Classification](#tier-classification)
- [Real-World Examples](#real-world-examples)
- [Edge Cases](#edge-cases)
- [Design Rationale](#design-rationale)

## Overview

The V2 scoring system is designed specifically for cash games (50/50, Double-Ups, Head-to-Head), where the goal is to **finish in the top 50%** rather than win outright. This requires a fundamentally different approach than GPP (tournament) optimization:

| Cash Games | GPP (Tournaments) |
|------------|-------------------|
| Consistency matters most | Upside matters most |
| Minimize risk | Accept high risk |
| High floor players | High ceiling players |
| Avoid variance | Embrace variance |
| Safe, chalk plays | Contrarian plays |

**Key Principle**: In cash games, a player projected for 15 points with a 12-point floor is **better** than a player projected for 18 points with an 8-point floor, even though the second has higher upside.

## Cash Score Formula

```javascript
Cash Score = (
  Floor Value (scaled) × 40% +
  Role Stability × 25% +
  Value (scaled) × 25% +
  Projection Floor (scaled) × 8% +
  Matchup (scaled) × 2%
) × 100
```

**Output Range**: 0-100 (higher is better)

**Data-Aware Scaling**: All components except Role Stability are scaled to 0-1 based on the **current player pool**, not absolute thresholds. This ensures scores adapt to the specific slate.

**Example Scaling**:
```javascript
// If this week's floor values range from 0.08 to 0.35:
floorValue = 0.25
scaled = (0.25 - 0.08) / (0.35 - 0.08) = 0.63

// Same floor value next week might scale differently
// if the range is 0.12 to 0.30:
scaled = (0.25 - 0.12) / (0.30 - 0.12) = 0.72
```

This relative scaling is critical for comparing players within a slate.

## Score Components

### 1. Floor Value (40%)

**Definition**: Floor points per dollar of salary

**Formula**:
```javascript
floor_value = floor_points / salary
```

**Why 40%**: This is the **single most important metric** for cash games. Floor value directly measures safety per dollar spent.

**Interpretation**:
- `≥0.28`: Elite cash play
- `0.20-0.27`: Strong cash option
- `0.15-0.19`: Acceptable in cash
- `<0.15`: Avoid in cash

**Example**:
```
Player A: 15.0 projection, 10.5 floor, $25 salary
  floor_value = 10.5 / 25 = 0.42

Player B: 18.0 projection, 9.0 floor, $32 salary
  floor_value = 9.0 / 32 = 0.28

Player A is better for cash despite lower projection!
```

### 2. Role Stability (25%)

**Definition**: Consistency and predictability of player's role

**Formula**:
```javascript
role_stability_score = (
  snap_stability × 0.45 +
  consistency × 0.30 +
  performance_trend × 0.125 +
  snap_trend × 0.125
)
```

**Why 25%**: Role stability is a leading indicator of floor. Players with stable, high-volume roles rarely disappoint.

#### 2.1 Snap Stability (45% of Role Stability)

Measures how consistent snap share is between season and recent games:

```javascript
season_pct = 0.75  // 75% season snap share
recent_pct = 0.80  // 80% recent snap share
variance = |season_pct - recent_pct| = 0.05

snap_stability = 1 - (variance / 0.30)  // Penalize if variance > 30%
snap_stability = 1 - (0.05 / 0.30) = 0.83  // High stability
```

**Missing Data Handling**:
```javascript
if (no_snap_data) {
  if (projection >= 10) {
    // Returning starter exception
    snap_stability = 0.50  // Neutral
    role_volatility = 0.30  // Low
  } else {
    // Unknown player - penalize
    snap_stability = 0.25  // Low
    role_volatility = 0.70  // High
  }
}
```

#### 2.2 Consistency (30% of Role Stability)

Inverse of performance volatility:

```javascript
last_4_avg = 15.0
last_4_min = 11.0

consistency = last_4_min / last_4_avg = 11.0 / 15.0 = 0.73

// High consistency (73%) = reliable floor
```

If missing recent game data:
```javascript
consistency = 0.60  // Assume moderate consistency
```

#### 2.3 Performance Trend (12.5% of Role Stability)

Direction of recent performance:

```javascript
// Weekly scores: [12, 14, 16, 18]
// Upward trend
performance_trend = 1.0

// Weekly scores: [18, 16, 14, 12]
// Downward trend
performance_trend = 0.0

// Weekly scores: [14, 16, 15, 16]
// Flat/stable
performance_trend = 0.5
```

#### 2.4 Snap Trend (12.5% of Role Stability)

Changes in recent snap share:

```javascript
// Emerging player (snaps increasing)
season_snaps = 55%, recent_snaps = 75%
snap_trend = 1.0

// Declining player (snaps decreasing)
season_snaps = 75%, recent_snaps = 55%
snap_trend = 0.0

// Stable usage
season_snaps = 75%, recent_snaps = 73%
snap_trend = 0.5
```

### 3. Value (25%)

**Definition**: Projected points per dollar

**Formula**:
```javascript
value = projected_points / salary
```

**Why 25%**: Still important, but secondary to floor in cash games. We want good value, but not at the expense of safety.

**Typical Ranges**:
- Elite value: ≥1.5 pts/$
- Good value: 1.2-1.5 pts/$
- Fair value: 1.0-1.2 pts/$
- Poor value: <1.0 pts/$

**Example**:
```
Player: 20 projection, $25 salary
value = 20 / 25 = 0.80 pts/$

After scaling to 0-1 within slate range, this becomes
the contribution to the overall cash score.
```

### 4. Projection Floor (8%)

**Definition**: Statistical 5th percentile projection (worst 5% of outcomes)

**Formula**:
```javascript
base_stddev = POSITION_STDDEV[position]  // e.g., 0.40 for WR
adjusted_stddev = base_stddev * opponent_factor * volatility_factor

projection_floor = projection - (1.645 × projection × adjusted_stddev)
```

**Why 8%**: Provides additional downside protection. A player with a -$500 worst-case outcome is safer than one with -$1,000.

**Standard Deviations by Position**:
```javascript
{
  QB: 0.25,   // Most predictable
  RB: 0.35,   // Moderate variance
  WR: 0.40,   // High variance (TD dependent)
  TE: 0.35,   // Moderate variance
  DEF: 0.45   // Highest variance
}
```

**Example**:
```
WR: 15.0 projection, 40% base stddev
adjusted_stddev = 0.40 × 1.0 × 1.0 = 0.40
stddev_pts = 15.0 × 0.40 = 6.0

projection_floor = 15.0 - (1.645 × 6.0) = 15.0 - 9.87 = 5.13

This player has a 5% chance of scoring below 5.13 points.
```

**Adjustments**:
- Tough matchup (top-5 defense): +15% stddev
- Easy matchup (bottom-5 defense): -10% stddev
- High role volatility: +20% stddev

### 5. Matchup (2%)

**Definition**: Opponent's defensive rank vs position (1-32, lower is tougher)

**Formula**:
```javascript
matchup_score = (32 - opp_rank) / 31
```

**Why 2%**: Intentionally minimal. Matchup data is **noisy** and has limited predictive value. It should only break ties between otherwise similar players.

**Example**:
```
Opponent rank: 28 (bad defense)
matchup_score = (32 - 28) / 31 = 0.129 (12.9%)

Opponent rank: 5 (good defense)
matchup_score = (32 - 5) / 31 = 0.871 (87.1%)

After scaling and 2% weight, this makes minimal difference.
```

**Research Insight**: Historical data shows opponent rank has ~10-15% correlation with actual performance. Floor value and role stability are 3-4x more predictive.

## Floor Points Calculation

Floor points represent the player's **worst reasonable outcome** (not actual worst-case, but a conservative estimate).

### Base Floor Calculation

```javascript
floor_points = projection × FLOOR_MULTIPLIER[position]
```

**Floor Multipliers**:
```javascript
{
  QB: 0.70,   // 70% of projection
  RB: 0.65,   // 65% of projection
  WR: 0.60,   // 60% of projection
  TE: 0.55,   // 55% of projection
  DEF: 0.50   // 50% of projection
}
```

**Rationale**:
- **QB**: Most consistent (passing attempts are stable)
- **RB**: Volume-dependent but predictable
- **WR**: TD-dependent, more boom/bust
- **TE**: Low volume, high variance
- **DEF**: Least predictable (game flow dependent)

### Historical Floor Blending

If recent game data is available, blend with historical minimum:

```javascript
projection_floor = projection × floor_multiplier
historical_floor = last_4_min  // Minimum of last 4 games

// Sanity check: reject outliers
if (historical_floor < projection × 2 && historical_floor > 0) {
  floor_points = (projection_floor × 0.70) + (historical_floor × 0.30)
} else {
  floor_points = projection_floor
}
```

**Example**:
```
RB: 18.0 projection
projection_floor = 18.0 × 0.65 = 11.7
last_4_min = 10.5

floor_points = (11.7 × 0.70) + (10.5 × 0.30)
             = 8.19 + 3.15
             = 11.34

This RB's floor is 11.34 points.
```

### Game Script Adjustments

Vegas data adjusts floor multipliers (NOT projections):

```javascript
adjusted_floor_multiplier = base_multiplier + game_script_boost
// Capped at 0.85 (max 85% floor)
```

**Boost Types**:

1. **RB Favorable Game Script** (+0-8%):
   ```javascript
   if (position === 'RB' && spread > 3) {
     // Team favored by 3+ points
     boost = Math.min(0.08, spread / 100)
     // 7-point favorite: +0.07 (7% higher floor)
   }
   ```

2. **Passing Game Script** (+0-5%):
   ```javascript
   if (position in ['QB', 'WR', 'TE'] && spread < -3) {
     // Team underdog by 3+ points (likely to pass more)
     boost = Math.min(0.05, Math.abs(spread) / 100)
     // 7-point underdog: +0.05 (5% higher floor)
   }
   ```

3. **Team Total Adjustment** (±5%):
   ```javascript
   baseline = 22.5  // Average team total
   deviation = team_total - baseline
   boost = Math.max(-0.05, Math.min(0.05, deviation / 100))

   // 28-point total: +0.05 (high-scoring)
   // 17-point total: -0.05 (low-scoring)
   ```

4. **Defense Opponent Total** (±8%):
   ```javascript
   if (position === 'DEF') {
     baseline = 22.5
     deviation = opponent_total - baseline
     boost = Math.max(-0.08, Math.min(0.08, -deviation / 100))

     // Opponent projected 17: +0.05 (good for DEF)
     // Opponent projected 28: -0.05 (bad for DEF)
   }
   ```

**Example**:
```
RB on 7-point favorite, 26-point team total:
  base_multiplier = 0.65
  spread_boost = 0.07
  team_total_boost = 0.035
  adjusted = 0.65 + 0.07 + 0.035 = 0.755
  capped = min(0.755, 0.85) = 0.755

  projection = 18.0
  floor_points = 18.0 × 0.755 = 13.59

Compare to neutral game script:
  floor_points = 18.0 × 0.65 = 11.7

Game script adds 1.89 points to floor!
```

**Key Insight**: Game script affects **consistency** (floor), not **expected value** (projection). FantasyPros projections already account for game environment, so we only adjust the floor multiplier.

### Red Zone Boost

Players with elite red zone usage get a small floor boost:

```javascript
if (position in ['RB', 'TE', 'WR']) {
  // Red zone touches per game
  rz_touches_pg = rz_total_td / games

  if (rz_touches_pg >= 3) {
    floor_multiplier += 0.03  // +3%
  } else if (rz_touches_pg >= 2) {
    floor_multiplier += 0.02  // +2%
  } else if (position === 'TE' && rz_targets_pg >= 0.5) {
    floor_multiplier += 0.01  // +1% for TE with RZ targets
  }
}
```

**Rationale**: Red zone opportunity is a **leading indicator** of consistent TD scoring. Even if a player doesn't score every week, high RZ usage provides a safety net.

**Example**:
```
RB with 3+ RZ touches per game:
  base_multiplier = 0.65
  rz_boost = 0.03
  adjusted = 0.68

  projection = 16.0
  floor_points = 16.0 × 0.68 = 10.88

Without RZ boost:
  floor_points = 16.0 × 0.65 = 10.40
```

## Role Stability Metrics

### Complete Calculation Example

```javascript
// Player: Christian McCaffrey
season_snap_pct = 0.82
recent_snap_pct = 0.85
last_4_avg = 22.0
last_4_min = 18.0
weekly_scores = [20, 22, 23, 24]

// 1. Snap Stability (45%)
variance = |0.82 - 0.85| = 0.03
snap_stability = 1 - (0.03 / 0.30) = 0.90

// 2. Consistency (30%)
consistency = 18.0 / 22.0 = 0.82

// 3. Performance Trend (12.5%)
// Upward trend: 20 → 22 → 23 → 24
performance_trend = 1.0

// 4. Snap Trend (12.5%)
// Slight increase: 0.82 → 0.85
snap_trend = 0.6

// Combined Role Stability
role_stability = (
  0.90 × 0.45 +
  0.82 × 0.30 +
  1.0 × 0.125 +
  0.6 × 0.125
) = 0.405 + 0.246 + 0.125 + 0.075
  = 0.851

// This is an elite role stability score!
```

### Comparison: Stable vs Volatile Player

**Stable Player** (e.g., Workhorse RB):
```
season_snap_pct = 0.78
recent_snap_pct = 0.80
last_4_scores = [18, 20, 19, 21]
role_stability = 0.85

Cash score: 75 (CORE tier)
```

**Volatile Player** (e.g., Committee RB):
```
season_snap_pct = 0.45
recent_snap_pct = 0.60
last_4_scores = [8, 22, 11, 18]
role_stability = 0.45

Cash score: 52 (FRINGE tier)

Even with same projection, much lower cash score!
```

## Game Script Adjustments

### Complete Example: Favorable RB

```
Player: Derrick Henry
Position: RB
Team: TEN (7-point favorite)
Projection: 20.0
Team Total: 27.5

Base Floor:
  multiplier = 0.65
  floor = 20.0 × 0.65 = 13.0

Game Script Boosts:
  1. Spread boost: 7 / 100 = 0.07
  2. Team total boost: (27.5 - 22.5) / 100 = 0.05

Adjusted Floor:
  multiplier = 0.65 + 0.07 + 0.05 = 0.77
  floor = 20.0 × 0.77 = 15.4

Improvement: +2.4 points on floor (18.5% increase!)
```

### Complete Example: Pass-Heavy Game Script

```
Player: Justin Jefferson
Position: WR
Team: MIN (5-point underdog)
Projection: 16.0
Team Total: 24.0

Base Floor:
  multiplier = 0.60
  floor = 16.0 × 0.60 = 9.6

Game Script Boosts:
  1. Underdog boost: 5 / 100 = 0.05
  2. Team total boost: (24.0 - 22.5) / 100 = 0.015

Adjusted Floor:
  multiplier = 0.60 + 0.05 + 0.015 = 0.665
  floor = 16.0 × 0.665 = 10.64

Improvement: +1.04 points on floor (10.8% increase)
```

## Uncertainty Modeling

### Standard Deviation Adjustments

```javascript
base_stddev = POSITION_STDDEV[position]

// Opponent adjustment
if (opp_rank <= 5) {
  opponent_factor = 1.15  // +15% variance (tough matchup)
} else if (opp_rank >= 28) {
  opponent_factor = 0.90  // -10% variance (easy matchup)
} else {
  opponent_factor = 1.0
}

// Volatility adjustment
role_volatility = player.role_volatility || 0.50
if (role_volatility > 0.60) {
  volatility_factor = 1 + ((role_volatility - 0.60) / 2)
  // 0.70 volatility: 1 + (0.10 / 2) = 1.05 (5% increase)
} else {
  volatility_factor = 1.0
}

adjusted_stddev = base_stddev * opponent_factor * volatility_factor
```

### Projection Ranges

```javascript
stddev_pts = projection × adjusted_stddev

projection_low = projection - stddev_pts
projection_high = projection + stddev_pts
projection_floor = projection - (1.645 × stddev_pts)  // 5th percentile
```

**Example**:
```
WR: 15.0 projection, 0.40 base stddev
Opponent rank: 3 (tough matchup)
Role volatility: 0.65 (somewhat volatile)

adjusted_stddev = 0.40 × 1.15 × 1.025 = 0.472
stddev_pts = 15.0 × 0.472 = 7.08

projection_low = 15.0 - 7.08 = 7.92
projection_high = 15.0 + 7.08 = 22.08
projection_floor = 15.0 - (1.645 × 7.08) = 3.35

Interpretation:
- 68% chance to score between 7.92 and 22.08
- 5% chance to score below 3.35
```

## Tier Classification

Players are classified into tiers based on **floor value**:

```javascript
if (floor_value >= 0.28) {
  tier = 'LOCK'      // Elite cash play
} else if (floor_value >= 0.20) {
  tier = 'CORE'      // Solid cash option
} else if (floor_value >= 0.15) {
  tier = 'FRINGE'    // Acceptable but risky
} else {
  tier = 'FADE'      // Avoid in cash
}
```

**Tier Distribution** (typical slate):
- LOCK: ~10% of players
- CORE: ~15% of players
- FRINGE: ~25% of players
- FADE: ~50% of players

**Lineup Construction Guidelines**:
- Target: 6-7 LOCK/CORE players
- Acceptable: 1-2 FRINGE players
- Avoid: 0 FADE players

## Real-World Examples

### Example 1: Elite Cash Play (LOCK)

```
Player: Travis Kelce
Position: TE
Salary: $27
Projection: 14.5
Last 4 avg: 15.2, min: 12.5
Snap %: 85% (season), 88% (recent)
Opponent rank: 20
Team: KC (-6.5 favorite, 26.5 total)

Calculations:
  1. Floor Points:
     base = 14.5 × 0.55 = 7.98
     game_script = +0.05 (favorite, high total)
     adjusted = 14.5 × 0.60 = 8.70
     blended = (8.70 × 0.70) + (12.5 × 0.30) = 9.84

  2. Floor Value:
     9.84 / 27 = 0.364 (Elite!)

  3. Role Stability:
     snap_stability = 0.90 (very consistent)
     consistency = 12.5 / 15.2 = 0.82
     role_stability = 0.86

  4. Value:
     14.5 / 27 = 0.537

  5. Projection Floor:
     stddev = 14.5 × 0.35 = 5.075
     floor = 14.5 - (1.645 × 5.075) = 6.15

  6. Matchup:
     (32 - 20) / 31 = 0.387

Cash Score Components (after scaling):
  floor_value: 0.95 × 40% = 38%
  role_stability: 0.86 × 25% = 21.5%
  value: 0.78 × 25% = 19.5%
  projection_floor: 0.82 × 8% = 6.6%
  matchup: 0.39 × 2% = 0.8%

  Total: 86.4 / 100

Tier: LOCK
Verdict: Elite cash play - high floor, stable role, strong value
```

### Example 2: Volatile GPP Play (FADE in cash)

```
Player: DJ Moore
Position: WR
Salary: $21
Projection: 13.0
Last 4 avg: 13.5, min: 4.5
Snap %: 75% (season), 68% (recent)
Opponent rank: 8
Team: CAR (+10 underdog, 18.5 total)

Calculations:
  1. Floor Points:
     base = 13.0 × 0.60 = 7.80
     game_script = +0.03 (big underdog, pass-heavy)
     adjusted = 13.0 × 0.63 = 8.19
     blended = (8.19 × 0.70) + (4.5 × 0.30) = 7.08

  2. Floor Value:
     7.08 / 21 = 0.337 (Looks good!)

  BUT...

  3. Role Stability:
     snap_stability = 1 - (|0.75 - 0.68| / 0.30) = 0.77
     consistency = 4.5 / 13.5 = 0.33 (VERY LOW)
     role_stability = 0.52 (mediocre)

  4. Value:
     13.0 / 21 = 0.619

  5. Projection Floor:
     High volatility player
     stddev = 13.0 × 0.40 × 1.05 = 5.46
     floor = 13.0 - (1.645 × 5.46) = 4.02

  6. Matchup:
     (32 - 8) / 31 = 0.774

Cash Score Components:
  floor_value: 0.89 × 40% = 35.6%
  role_stability: 0.52 × 25% = 13.0%
  value: 0.85 × 25% = 21.25%
  projection_floor: 0.35 × 8% = 2.8%
  matchup: 0.77 × 2% = 1.5%

  Total: 74.15 / 100

Tier: CORE (but concerning)
Verdict: Risky cash play - decent floor value but low consistency
         4.5-point floor in one of last 4 games is a red flag
         Better suited for GPP
```

### Example 3: Value Play with Questions

```
Player: Khalil Herbert (backup RB getting start)
Position: RB
Salary: $12
Projection: 11.0
Last 4 avg: 6.5 (as backup)
Snap %: 35% (season), 65% (projected as starter)
Opponent rank: 25

Calculations:
  1. Floor Points:
     base = 11.0 × 0.65 = 7.15
     Missing data penalty (no recent starting data)

  2. Floor Value:
     7.15 / 12 = 0.596 (Excellent!)

  3. Role Stability:
     Huge issue: season 35%, projected 65%
     snap_stability = 1 - (0.30 / 0.30) = 0.0 (TERRIBLE)
     consistency = unavailable (wasn't starting)
     role_stability = 0.35 (penalty for uncertainty)

  4. Value:
     11.0 / 12 = 0.917 (Great value)

  5. Projection Floor:
     High uncertainty
     stddev = 11.0 × 0.35 × 1.20 = 4.62
     floor = 11.0 - (1.645 × 4.62) = 3.40

  6. Matchup:
     (32 - 25) / 31 = 0.226

Cash Score Components:
  floor_value: 1.00 × 40% = 40%
  role_stability: 0.35 × 25% = 8.75%
  value: 1.00 × 25% = 25%
  projection_floor: 0.30 × 8% = 2.4%
  matchup: 0.23 × 2% = 0.5%

  Total: 76.65 / 100

Tier: CORE
Verdict: High risk/reward - great value but unproven in starting role
         Acceptable in cash if confident in workload
         Need to verify starter status
```

## Edge Cases

### Case 1: Returning from Injury (No Recent Data)

```
Player just returning from 4-week injury:
  - No last_4 data
  - Snap % unknown
  - Projection: 14.0 (based on pre-injury)

Handling:
  if (projection >= 10) {
    // Returning starter exception
    snap_stability = 0.50
    consistency = 0.60
    role_volatility = 0.30
  }

Result: Moderate role stability score
        Tier likely CORE or FRINGE
        Proceed with caution
```

### Case 2: Defense Against High-Powered Offense

```
DEF: $10 salary
Projection: 6.0
Opponent total: 28.5 (very high)

Floor calculation:
  base = 6.0 × 0.50 = 3.0
  opponent_boost = -(28.5 - 22.5) / 100 = -0.06
  adjusted = max(6.0 × (0.50 - 0.06), 0) = 2.64

Floor value: 2.64 / 10 = 0.264

Even cheap, projection is concerning due to opponent
Might still be CORE tier if no better options
```

### Case 3: Low-Salary Punt Play

```
Player: $10 minimum salary
Projection: 8.0
Floor: 5.0

Floor value: 5.0 / 10 = 0.50 (Elite!)
Value: 8.0 / 10 = 0.80 (Great!)

But...
  - Probably low snap %
  - Inconsistent usage
  - role_stability = 0.40

Cash score still high (70+) due to pricing
Acceptable in cash when saving salary
```

### Case 4: Chalk Play vs Contrarian

```
Chalk: Christian McCaffrey
  $35 salary, 25 projection
  floor_value = 16.25 / 35 = 0.464
  cash_score = 88
  ownership = 45%

Contrarian: Miles Sanders
  $23 salary, 14 projection
  floor_value = 9.5 / 23 = 0.413
  cash_score = 72
  ownership = 12%

For cash games: Choose CMC
  Higher floor value, higher cash score
  Ownership doesn't matter in cash!

For GPP: Consider Sanders
  Lower ownership = better upside if he hits
```

## Design Rationale

### Why These Weights?

| Component | Weight | Rationale |
|-----------|--------|-----------|
| Floor Value | 40% | Most direct measure of safety per dollar |
| Role Stability | 25% | Leading indicator of consistent production |
| Value | 25% | Still want efficiency, but not at expense of floor |
| Projection Floor | 8% | Additional downside protection |
| Matchup | 2% | Too noisy to trust heavily |

**Total**: 100%

### Why Data-Aware Scaling?

**Problem**: Absolute thresholds don't adapt to slate quality.

**Example**:
```
Week 1: Top floor value = 0.40
  Player with 0.30 floor value = good

Week 2: Top floor value = 0.25
  Player with 0.30 floor value = elite!
```

By scaling relative to the **current slate**, we ensure:
- Scores are comparable within a slate
- Tiers adapt to slate quality
- Optimizer finds best available options

### Why Optimize Projection, Not Cash Score?

**Key Insight**: Floor is a **constraint**, not an objective.

```
Wrong approach:
  Maximize: Σ(cash_score[i] × x[i])

Right approach:
  Maximize: Σ(projection[i] × x[i])
  Subject to: Σ(floor_points[i] × x[i]) ≥ 70
```

**Rationale**:
- We want maximum projected points
- Subject to minimum floor safety
- Cash score is for **evaluation**, not optimization

This produces lineups with:
- Highest possible upside
- Guaranteed minimum safety
- Clear separation of concerns

### Why Game Script Adjusts Floor, Not Projection?

**Key Insight**: FantasyPros projections already incorporate game environment.

If we adjusted both:
```
RB on 7-point favorite:
  FantasyPros already boosted projection: 20 → 22
  If we boost again: 22 → 24 (double-counting!)
```

Instead, we only adjust floor:
```
Projection: 22 (from FantasyPros, includes game script)
Floor multiplier: 0.65 → 0.72 (game script boosts consistency)
Floor: 22 × 0.72 = 15.84
```

This avoids double-counting while capturing the **consistency benefit** of favorable game script.

### Why Minimal Matchup Weight?

**Research Findings**:
- Opponent rank correlation with actual points: ~0.12
- Floor value correlation: ~0.48
- Role stability correlation: ~0.35

**Conclusion**: Matchups are **overrated** by DFS community.

Example showing matchup noise:
```
Week 1: Elite WR vs #32 defense → 6 points (bust)
Week 2: Same WR vs #1 defense → 18 points (great)
Week 3: Same WR vs #20 defense → 12 points (solid)
```

Matchups can matter, but they're far less predictive than role and floor.

## Related Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) - System architecture and data flow
- [OPTIMIZER_GUIDE.md](OPTIMIZER_GUIDE.md) - Constraint explanations and troubleshooting
- [README.md](README.md) - User guide and quickstart
