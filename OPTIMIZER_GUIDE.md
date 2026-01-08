# Optimizer Guide

This document provides a comprehensive guide to using the Yahoo DFS Lineup Optimizer, including constraint explanations, troubleshooting, and advanced usage.

## Table of Contents

- [Quick Start](#quick-start)
- [How ILP Optimization Works](#how-ilp-optimization-works)
- [Constraints Explained](#constraints-explained)
- [Locked Players](#locked-players)
- [Lineup Evaluation](#lineup-evaluation)
- [Constraint Relaxation](#constraint-relaxation)
- [Troubleshooting](#troubleshooting)
- [Advanced Configuration](#advanced-configuration)
- [Performance Tuning](#performance-tuning)
- [API Reference](#api-reference)

## Quick Start

### Using the UI

1. **Upload Required Data**:
   - Yahoo Salaries (required)
   - PFR Season Stats (required)
   - FantasyPros Projections (required)

2. **Upload Optional Enrichment Data**:
   - Weekly Performance (last 4 games)
   - Snap Counts (season & recent)
   - Defense Rankings
   - Vegas Lines (spreads, totals)
   - Red Zone Stats

3. **Navigate to Lineup Optimizer Panel**

4. **Optionally Lock Players**:
   - Click players in "Top Players" or "Top Value Plays" panels
   - Locked players are guaranteed in the lineup

5. **Click "Generate Lineups"**

6. **Review Results**:
   - Lineup with player details
   - Statistics (salary, projection, floor)
   - Fragility score and warnings
   - Selection explanations

### Using the API

```javascript
import { LineupOptimizer } from './utils/LineupOptimizer.js';

// Optimize single lineup
const result = await LineupOptimizer.optimizeV2(
  processedData,    // Array of player objects
  {},               // Constraint overrides (optional)
  []                // Locked players (optional)
);

// Access results
console.log('Lineup:', result.lineup);
console.log('Stats:', result.stats);
console.log('Method:', result.method);        // 'ilp'
console.log('Warnings:', result.warnings);
console.log('Fragility:', result.fragility);
console.log('Explanations:', result.explanation);

// Generate multiple lineups
const lineups = await LineupOptimizer.generateLineupsV2(
  processedData,
  3,                // Count
  {},               // Constraints
  []                // Locked players
);
```

## How ILP Optimization Works

### Integer Linear Programming Basics

**ILP (Integer Linear Programming)** is a mathematical optimization technique that finds the best solution from a set of discrete choices.

**Key Concept**: Unlike greedy algorithms that make locally optimal choices, ILP considers **all possible lineups simultaneously** and finds the **globally optimal** solution.

### Optimization Formulation

#### Decision Variables

For each player `i`, we have a binary decision variable `x[i]`:
```
x[i] = 1  if player i is selected
x[i] = 0  if player i is not selected
```

#### Objective Function

**Maximize total projected points**:
```
Maximize: Σ(projected_points[i] × x[i])
```

**Why projection?** We want the lineup with the highest expected score, subject to safety constraints.

**Not cash score?** No! Cash score is for **evaluation** and **filtering**, not optimization. The optimizer should maximize expected points, and the floor constraint ensures safety.

### Constraints

#### Hard Constraints (Must be satisfied)

1. **Salary Cap**:
   ```
   Σ(salary[i] × x[i]) ≤ 200
   ```
   Total salary cannot exceed $200.

2. **Minimum Salary** (use your money):
   ```
   Σ(salary[i] × x[i]) ≥ 195
   ```
   Should spend at least $195 (within $5 of cap).

3. **Floor Safety**:
   ```
   Σ(floor_points[i] × x[i]) ≥ 70
   ```
   Lineup floor must be at least 70 points (configurable).

   **Why 70?** With floor multipliers of 0.55-0.70, a 70-point floor corresponds to ~110-120 expected points, which is typical for cash games.

4. **High-Salary Studs** (at least 2):
   ```
   Σ(x[i] : salary[i] ≥ 25) ≥ 2
   ```
   Forces at least 2 players with salary ≥ $25.

   **Why?** Prevents "all mid-tier" lineups. Elite players have higher floors per dollar at the top of the salary range.

5. **Position Requirements**:
   ```
   Σ(x[i] : position[i] = 'QB') = 1
   Σ(x[i] : position[i] = 'DEF') = 1

   2 ≤ Σ(x[i] : position[i] = 'RB') ≤ 3
   3 ≤ Σ(x[i] : position[i] = 'WR') ≤ 4
   1 ≤ Σ(x[i] : position[i] = 'TE') ≤ 2

   Σ(x[i]) = 9
   ```

   **FLEX handling**: The flexible ranges (2-3 RB, 3-4 WR, 1-2 TE) allow the optimizer to choose the best FLEX player.

6. **Team Diversity**:
   ```
   For each team t:
     Σ(x[i] : team[i] = t) ≤ 3
   ```
   Maximum 3 players from any single team.

   **Why?** Reduces correlation risk. If one team has a bad game, you don't want 4+ players impacted.

7. **Offense vs Defense**:
   ```
   If DEF from team A is selected:
     No offensive player from opponent of team A
   ```

   **Example**: Can't have Bills QB and Dolphins DEF.

   **Why?** Negative correlation. If QB scores well, DEF likely scores poorly.

#### Soft Constraints (Pre-filtering)

These are applied **before** optimization:

1. **Minimum Floor Value**:
   ```
   Include only players where floor_value ≥ 0.10
   ```
   Players with very low floor value aren't cash game viable.

2. **FADE Tier Exclusion**:
   ```
   Exclude players with cash_tier = 'FADE'
   ```
   FADE tier players are too risky for cash games.

3. **Projection Filter**:
   ```
   Include only players where projection > 0
   ```
   Players without projections (injured/inactive) are excluded.

### Why ILP vs Greedy?

| Aspect | ILP (This System) | Greedy Algorithm |
|--------|-------------------|------------------|
| **Optimality** | Provably optimal | "Good enough" |
| **Speed** | ~1 second | ~100 ms |
| **Constraints** | Handles complex interactions | Limited constraint types |
| **Consistency** | Deterministic | Deterministic |
| **Flexibility** | Easy to add constraints | Hard to add constraints |

**Example where greedy fails**:
```
Players:
  A: $35, 25 projection, 18 floor
  B: $25, 16 projection, 12 floor
  C: $25, 15 projection, 11 floor

Greedy picks A first (best value).
But if remaining budget is $40, and only $10 players are left,
greedy might not use full budget effectively.

ILP considers all combinations and picks the globally optimal lineup.
```

### HiGHS Solver

The system uses **HiGHS** (High-Performance Software for Linear Optimization), an open-source LP/MIP solver.

**Key Features**:
- WebAssembly version runs in browser
- Extremely fast (< 1 second for 400 players)
- Production-quality solver used in industry
- Supports both LP (continuous) and MIP (integer) problems

**Performance**:
```
Problem size: 400 players, 30 constraints
Solution time: ~500ms (typical)
Iterations: ~1000 (varies)
```

## Constraints Explained

### Yahoo NFL Roster Structure

| Position | Min | Max | Notes |
|----------|-----|-----|-------|
| QB | 1 | 1 | Exactly one quarterback |
| RB | 2 | 3 | 2 required + 1 optional FLEX |
| WR | 3 | 4 | 3 required + 1 optional FLEX |
| TE | 1 | 2 | 1 required + 1 optional FLEX |
| DEF | 1 | 1 | Exactly one defense/special teams |
| **Total** | **9** | **9** | Full roster |

**FLEX Position**: One of the 9 slots is FLEX, which can be filled by RB, WR, or TE. This is why RB/WR/TE have ranges instead of fixed counts.

**Example Valid Rosters**:
```
1 QB, 2 RB, 3 WR, 2 TE, 1 DEF  (TE in FLEX)
1 QB, 3 RB, 3 WR, 1 TE, 1 DEF  (RB in FLEX)
1 QB, 2 RB, 4 WR, 1 TE, 1 DEF  (WR in FLEX)
```

### Salary Constraints

#### Salary Cap ($200)

```
Σ(salary[i] × x[i]) ≤ 200
```

**Hard limit**: Cannot exceed $200 total salary.

**Typical Salaries**:
- Elite QB: $32-38
- Elite RB/WR: $28-35
- Elite TE: $22-28
- Mid-tier skill: $18-25
- Value plays: $12-18
- Punt plays: $10-12
- DEF: $10-16

**Salary Distribution Example**:
```
QB:  $34  (elite)
RB1: $30  (elite)
RB2: $22  (value)
WR1: $28  (elite)
WR2: $24  (solid)
WR3: $18  (value)
TE:  $20  (solid)
DEF: $12  (mid)
FLEX (RB): $12 (punt)

Total: $200 (perfect)
```

#### Minimum Salary ($195)

```
Σ(salary[i] × x[i]) ≥ 195
```

**Why?** Leaving $5+ on the table means you're not maximizing value. Almost always, spending more salary = better players.

**Exception**: Sometimes the optimal lineup leaves $1-2 unused due to pricing inefficiencies. This is acceptable.

#### Minimum High-Salary Players (2)

```
Σ(x[i] : salary[i] ≥ 25) ≥ 2
```

**Why this matters**:
- Elite players ($25+) often have the **best floor value** due to consistent, high-volume roles
- Prevents "all mid-tier" lineups which lack anchors
- Forces salary diversity

**Example**:
```
With constraint: $35 QB + $30 RB + seven $19 players = $198
Without: Nine $22 players = $198

The first lineup has higher floor due to elite anchors.
```

### Team Diversity Constraint

```
For each team t:
  Σ(x[i] : team[i] = t) ≤ 3
```

**Maximum 3 players from same team**.

**Why?**
- **Correlation risk**: If KC has a bad game, you don't want 4 KC players
- **Game flow risk**: One bad script hurts multiple players
- **Ceiling**: 4+ from one team limits upside from other games

**When it matters**:
```
Bad: Patrick Mahomes (KC), Travis Kelce (KC),
     Tyreek Hill (MIA), Justin Jefferson (MIN)
     Isiah Pacheco (KC), Rashee Rice (KC)

This lineup has 4 KC players - if KC scores 17, your lineup is toast.

Better: Patrick Mahomes (KC), Travis Kelce (KC),
        Tyreek Hill (MIA), Justin Jefferson (MIN)
        Josh Jacobs (LV), Rashee Rice (KC)

Only 3 KC players - more diversified.
```

### Offense vs Defense Constraint

```
If DEF from team A is selected:
  No offensive players from opponent of team A
```

**Example**:
```
Blocked: Josh Allen (BUF) + Dolphins DEF
  (Bills play Dolphins, so Allen faces MIA DEF)

Allowed: Josh Allen (BUF) + Patriots DEF
  (Different opponents)
```

**Why?**
- **Negative correlation**: QB/WR/RB score more when DEF scores less
- **Direct conflict**: Can't have both sides win

**Implementation**:
```javascript
// Check opponent matchup
if (lineup.has(DEF from team X) &&
    player.team == opponent_of_X) {
  block_player()
}
```

### Floor Safety Constraint

```
Σ(floor_points[i] × x[i]) ≥ floor_minimum
```

**Default**: 70 points (configurable)

**How it works**:
1. Each player has a `floor_points` value (typically 55-70% of projection)
2. Sum of all floor points must be ≥ threshold
3. Ensures lineup won't bust even if everyone hits their floor

**Example**:
```
Lineup floor calculation:
  QB:  18 proj → 12.6 floor (70%)
  RB1: 20 proj → 13.0 floor (65%)
  RB2: 14 proj → 9.1 floor (65%)
  WR1: 16 proj → 9.6 floor (60%)
  WR2: 15 proj → 9.0 floor (60%)
  WR3: 12 proj → 7.2 floor (60%)
  TE:  10 proj → 5.5 floor (55%)
  FLEX: 13 proj → 8.45 floor (65%, RB)
  DEF: 8 proj → 4.0 floor (50%)

Total floor: 78.45 points ✓ (meets 70-point minimum)
Total projection: 126 points

This lineup is safe for cash games.
```

**Tuning the threshold**:
```javascript
// Conservative (safer)
{ optimizer: { floorPointsMinimum: 85 } }

// Balanced (default)
{ optimizer: { floorPointsMinimum: 70 } }

// Aggressive (higher ceiling, riskier)
{ optimizer: { floorPointsMinimum: 60 } }
```

## Locked Players

### How to Lock Players

**UI**: Click player cards in "Top Players" or "Top Value Plays" panels.

**API**:
```javascript
const lockedPlayers = [
  { name: 'Patrick Mahomes', position: 'QB', team: 'KC' },
  { name: 'Travis Kelce', position: 'TE', team: 'KC' }
];

const result = await LineupOptimizer.optimizeV2(
  processedData,
  {},
  lockedPlayers
);
```

### Locked Player Constraints

When you lock players, they are:
1. **Preserved** during pre-filtering (won't be removed even if low floor value)
2. **Fixed** in the LP model (`x[i] = 1`)
3. **Counted** against position/team limits

### Position Limits for Locked Players

| Position | Max Locks | Rationale |
|----------|-----------|-----------|
| QB | 1 | Only 1 QB slot |
| RB | 3 | 2 RB + FLEX |
| WR | 4 | 3 WR + FLEX |
| TE | 2 | 1 TE + FLEX |
| DEF | 1 | Only 1 DEF slot |

**Important**: You can lock up to 3 RBs OR 4 WRs, but not both (total must be ≤9).

### Locked Player Warnings

The system validates locked players and warns you if:

1. **Too many at position**:
   ```
   Warning: You locked 4 RBs, but max is 3
   ```

2. **Exceeds salary cap**:
   ```
   Warning: Locked players total $180, only $20 remaining for 6 players
   ```

3. **Violates team diversity**:
   ```
   Warning: You locked 4 KC players, but max is 3 per team
   ```

4. **Creates infeasibility**:
   ```
   Error: Cannot create valid lineup with locked players
   ```

### Best Practices for Locks

**DO**:
- Lock 1-3 players you're highly confident in
- Lock studs to anchor your lineup
- Lock players in favorable matchups

**DON'T**:
- Lock 5+ players (reduces optimization space)
- Lock players in same game on both sides
- Lock low-floor punts (defeats purpose of cash optimization)

### Example Locking Strategies

**Conservative** (lock 1-2 studs):
```javascript
const locked = [
  { name: 'Christian McCaffrey', position: 'RB', team: 'SF' }
];
// Let optimizer fill other 8 slots
```

**Moderate** (lock 2-3 players):
```javascript
const locked = [
  { name: 'Patrick Mahomes', position: 'QB', team: 'KC' },
  { name: 'Christian McCaffrey', position: 'RB', team: 'SF' },
  { name: 'Travis Kelce', position: 'TE', team: 'KC' }
];
// 6 slots remaining for optimizer
```

**Aggressive** (lock 4-5 players):
```javascript
const locked = [
  { name: 'Patrick Mahomes', position: 'QB', team: 'KC' },
  { name: 'Christian McCaffrey', position: 'RB', team: 'SF' },
  { name: 'Tyreek Hill', position: 'WR', team: 'MIA' },
  { name: 'Travis Kelce', position: 'TE', team: 'KC' },
  { name: 'Keenan Allen', position: 'WR', team: 'CHI' }
];
// Only 4 slots for optimizer - may struggle to meet constraints
```

## Lineup Evaluation

### Statistics

```javascript
import { LineupEvaluator } from './optimizer/LineupEvaluator.js';

const evaluator = new LineupEvaluator(lineup, allPlayers);
const stats = evaluator.getStats();

console.log(stats);
// {
//   totalSalary: 198,
//   salaryRemaining: 2,
//   totalProjection: 145.3,
//   totalProjected: 145.3,  // Alias
//   totalFloor: 102.1,
//   avgCashScore: 72.4
// }
```

**Interpreting Stats**:
- **Total Salary**: Should be 195-200
- **Total Projection**: Typically 130-160 for main slate
- **Total Floor**: Should be 85-110 (60-75% of projection)
- **Avg Cash Score**: 65+ is good, 70+ is great

### Fragility Score

**Measures lineup risk** (lower is better):

```javascript
const fragility = evaluator.getFragilityScore();

console.log(fragility);
// {
//   score: 15,
//   rating: 'Excellent',  // Excellent/Good/Fair/Risky
//   top2Percentage: '38.2',
//   tierBreakdown: { LOCK: 4, CORE: 3, FRINGE: 2, FADE: 0 }
// }
```

**Score Calculation**:
```javascript
score = 0

// Penalize top-heavy lineups
if (top_2_projection > 45% of total) score += 20
if (top_2_projection > 50% of total) score += 20

// Penalize risky players
score += FADE_count × 15
score += FRINGE_count × 5

// Reward safe players
score -= LOCK_count × 5

// Rating
if (score ≤ 10) rating = 'Excellent'
else if (score ≤ 25) rating = 'Good'
else if (score ≤ 40) rating = 'Fair'
else rating = 'Risky'
```

**What makes a lineup fragile?**
1. **Top-heavy**: 2 players account for 50%+ of projection
2. **Too many FADE players**: Low floor values
3. **Too many FRINGE players**: Inconsistent roles

**Example**:
```
Fragile Lineup:
  - CMC: 28 proj (30% of total)
  - Tyreek Hill: 22 proj (24% of total)
  - Top 2: 54% of projection (very top-heavy)
  - Tier breakdown: 2 LOCK, 2 CORE, 3 FRINGE, 2 FADE
  - Fragility: 65 (Risky)

Balanced Lineup:
  - CMC: 26 proj (20% of total)
  - Tyreek Hill: 18 proj (14% of total)
  - Top 2: 34% of projection (well-distributed)
  - Tier breakdown: 4 LOCK, 4 CORE, 1 FRINGE, 0 FADE
  - Fragility: 10 (Excellent)
```

### Selection Explanations

**Why was each player selected?**

```javascript
const explanations = evaluator.explainSelections();

console.log(explanations[0]);
// {
//   player: 'Patrick Mahomes',
//   position: 'QB',
//   salary: 35,
//   projection: 24.5,
//   floorPoints: 17.15,
//   cashScore: 84,
//   tier: 'LOCK',
//   reasons: [
//     'Elite cash play (LOCK tier)',
//     'High floor player',
//     'Strong value play'
//   ],
//   projectionDiffVsNext: 3.2,  // 3.2 points better than next best QB
//   cashScorePercentile: 5,     // Top 5% of QBs
//   alternatives: [
//     { name: 'Josh Allen', salary: 33, projection: 21.3, floorPoints: 14.91 },
//     { name: 'Joe Burrow', salary: 29, projection: 20.1, floorPoints: 14.07 },
//     ...
//   ]
// }
```

**Reasons Generated**:
- **Elite cash play (LOCK tier)**: `cash_tier === 'LOCK'`
- **Strong cash option (CORE tier)**: `cash_tier === 'CORE'`
- **High floor player**: `floor_ratio >= 0.70`
- **Favorable matchup**: `opp_rank_vs_pos <= 10`
- **Strong value play**: `value >= 1.3`

**Using Explanations**:
1. **Understand picks**: Why was this player chosen over alternatives?
2. **Identify weaknesses**: Players without strong reasons are potential swaps
3. **Compare alternatives**: See what you're giving up by not picking them

## Constraint Relaxation

### What is Constraint Relaxation?

If the optimizer **cannot find a valid lineup** with all constraints, it progressively **relaxes** (loosens) constraints until a solution is found.

**Relaxation Order** (safest to riskiest):
1. Reduce floor minimum (70 → 60 → 50 → 40)
2. Remove minimum salary constraint
3. Remove high-salary player constraint

### Relaxation Strategies

#### Strategy 1: Reduce Floor Minimum

```
Original: floor_points >= 70
Try: floor_points >= 60
Try: floor_points >= 50
Try: floor_points >= 40
```

**When it helps**: Not enough high-floor players available.

**Example**:
```
Issue: With locked punts, can't reach 70-point floor
Solution: Relax to 60-point floor
Result: Lineup with 62-point floor (still reasonable)
```

#### Strategy 2: Remove Minimum Salary

```
Original: total_salary >= 195
Relaxed: (constraint removed)
```

**When it helps**: Salary space is tight with locked players.

**Example**:
```
Issue: Locked 3 players for $110, can't fill 6 slots for $85-90
Solution: Allow lineup with $187 total
Result: Lineup leaves $13 unused (not ideal but valid)
```

#### Strategy 3: Remove High-Salary Minimum

```
Original: at_least_2_players >= $25
Relaxed: (constraint removed)
```

**When it helps**: Not enough elite players available or affordable.

**Example**:
```
Issue: With locked mid-tier players, can't afford 2 studs
Solution: Allow lineup with 1 stud
Result: Lineup with 1 $30 player, rest $15-22
```

### When Relaxation Fails

If all relaxation strategies fail:
```
Error: Unable to generate valid lineup
```

**Common causes**:
1. **Too many locked players** at same position
2. **Locked players violate team diversity** (4+ from one team)
3. **Insufficient salary** with locked players
4. **No eligible players** left after filtering

**How to fix**:
1. Remove some locked players
2. Verify locked players don't exceed position limits
3. Check that locked players leave enough salary for remaining slots
4. Ensure data has enough active players

## Troubleshooting

### Problem: ILP Solver Fails

**Symptoms**:
```
Error: Optimization failed: Could not generate valid lineup
```

**Diagnosis**:
```javascript
// Check locked players
console.log('Locked:', lockedPlayers);
// Ensure not too many at each position

// Check player pool size
console.log('Eligible players:', players.filter(p => p.cash_tier !== 'FADE').length);
// Should be 100+ for main slate

// Check salary budget
const lockedSalary = lockedPlayers.reduce((sum, p) => sum + p.salary, 0);
console.log('Locked salary:', lockedSalary, 'Remaining:', 200 - lockedSalary);
```

**Solutions**:
1. **Remove locked players**: Especially if you locked 5+
2. **Check position limits**: Can't lock 4 RBs
3. **Verify data**: Ensure merge was successful
4. **Check filters**: Maybe too many players filtered out

### Problem: Lineup Leaves Too Much Salary

**Symptoms**:
```
Stats: { totalSalary: 187, salaryRemaining: 13 }
```

**Diagnosis**:
```javascript
// Check if minimum salary constraint was relaxed
console.log('Method:', result.method);  // Should be 'ilp'

// Check player pool
const eligibleExpensive = players.filter(p =>
  p.salary >= 25 && p.cash_tier !== 'FADE'
).length;
console.log('Eligible studs:', eligibleExpensive);
```

**Solutions**:
1. **Increase floor minimum**: Forces more expensive players
   ```javascript
   { optimizer: { floorPointsMinimum: 80 } }
   ```

2. **Remove low-salary players**: Filter out minimum-salary players
   ```javascript
   const filtered = players.filter(p => p.salary >= 12);
   ```

3. **Lock a stud**: Force an expensive player
   ```javascript
   const locked = [{ name: 'Christian McCaffrey', position: 'RB', team: 'SF' }];
   ```

### Problem: Poor Lineup Quality

**Symptoms**:
```
Fragility: { score: 65, rating: 'Risky', tierBreakdown: { FADE: 3 } }
```

**Diagnosis**:
```javascript
// Check data merge
console.log('Players with projections:',
  players.filter(p => p.projected_points > 0).length
);

// Check cash tiers
const tierCounts = {};
players.forEach(p => {
  tierCounts[p.cash_tier] = (tierCounts[p.cash_tier] || 0) + 1;
});
console.log('Tier distribution:', tierCounts);
```

**Solutions**:
1. **Verify data merge**: Check console for merge warnings
2. **Upload all required data**: Especially FantasyPros projections
3. **Check enrichment**: Ensure snap counts and weekly data loaded
4. **Increase floor minimum**: Forces higher-quality players

### Problem: Optimizer Too Slow

**Symptoms**:
```
Optimization takes 5+ seconds
```

**Diagnosis**:
```javascript
// Check player pool size
console.log('Total players:', players.length);
// 400-500 is normal, 1000+ is slow

// Check constraint complexity
console.log('Locked players:', lockedPlayers.length);
// 5+ locked players adds complexity
```

**Solutions**:
1. **Pre-filter more aggressively**:
   ```javascript
   const filtered = players.filter(p =>
     p.cash_score >= 40 && p.salary >= 10
   );
   ```

2. **Increase floor value filter**:
   ```javascript
   { optimizer: { minPlayerFloorValue: 0.12 } }
   ```

3. **Reduce locked players**: 1-3 is ideal

### Problem: Lineup Has 4+ from Same Team

**Symptoms**:
```
Validation Error: Too many players from KC (4)
```

**Diagnosis**:
```javascript
// Check locked players
const teamCounts = {};
lockedPlayers.forEach(p => {
  teamCounts[p.team] = (teamCounts[p.team] || 0) + 1;
});
console.log('Locked by team:', teamCounts);
```

**Solutions**:
1. **Remove locked player**: Unlock one from that team
2. **Verify constraint**: Ensure `maxSameTeam` is set correctly
   ```javascript
   { correlation: { maxSameTeam: 3 } }
   ```

### Problem: Projection Seems Wrong

**Symptoms**:
```
Player: 'Injured Guy', projection: 18.5
```

**Diagnosis**:
```javascript
// Check FantasyPros match
console.log('FP matched:', player.fp_matched);
console.log('Yahoo projection:', player.yahoo_projection);
console.log('Projected points:', player.projected_points);

// Check injury status
console.log('Injury status:', player.injury_status);
console.log('Is injured:', player.is_injured);
```

**Solutions**:
1. **Re-download FantasyPros**: Ensure latest projections
2. **Check data merge**: Look for name mismatches
3. **Manually adjust**: Override projection if needed

### Problem: DEF Projection is 0

**Symptoms**:
```
DEF: 'Buffalo Bills', projection: 0
```

**Diagnosis**:
```javascript
// Check how DEF names are matched
console.log('Player name:', player.player_name);
console.log('Team:', player.team);
console.log('FP matched:', player.fp_matched);
```

**Solutions**:
1. **Check FantasyPros format**: DEF should be team abbr (BUF, KC, etc.)
2. **Verify team normalization**: `BUF` vs `Buffalo` vs `Bills`
3. **Manual projection**: Add DEF projections manually if needed

## Advanced Configuration

### Constraint Overrides

```javascript
const customConstraints = {
  // Salary constraints
  salaryCap: 200,
  maxSalaryRemaining: 3,  // Stricter (default: 5)

  // Roster requirements
  roster: {
    total: 9,
    QB: { min: 1, max: 1 },
    RB: { min: 2, max: 3 },
    WR: { min: 3, max: 4 },
    TE: { min: 1, max: 2 },
    DEF: { min: 1, max: 1 }
  },

  // Correlation rules
  correlation: {
    maxSameTeam: 2,  // Stricter (default: 3)
    maxQBPassCatchers: 2,  // Max QB + pass catchers from same team
    blockOffenseVsOpposingDef: true
  },

  // Optimizer settings
  optimizer: {
    objective: 'projection',  // 'projection' or 'cashScore'
    floorPointsMinimum: 75,   // Default: 70
    minPlayerFloorValue: 0.12, // Default: 0.10
    excludeFadeTier: true,    // Default: true
    minHighSalaryPlayers: 2,  // Players >= $25
    minHighSalaryThreshold: 27  // Default: 25
  }
};

const result = await LineupOptimizer.optimizeV2(
  processedData,
  customConstraints,
  lockedPlayers
);
```

### Objective Function

Two options:

**1. Projection (Recommended)**:
```javascript
{ optimizer: { objective: 'projection' } }
```
- Maximizes expected points
- Floor constraint ensures safety
- Theoretically sound

**2. Cash Score**:
```javascript
{ optimizer: { objective: 'cashScore' } }
```
- Maximizes composite cash score
- Less flexible (can't tune floor independently)
- May over-optimize for safety

**When to use cashScore objective**:
- You want the optimizer to heavily favor floor over ceiling
- You don't want to tune floor threshold manually
- You're in an extremely safe cash pool

### Floor Threshold Tuning

```javascript
// Very conservative (prioritize safety)
{ optimizer: { floorPointsMinimum: 95 } }
// Expected lineup: 140-150 projection, 95 floor
// Use for: Small cash games, beginner-friendly pools

// Conservative (safe)
{ optimizer: { floorPointsMinimum: 85 } }
// Expected lineup: 135-145 projection, 85 floor
// Use for: Standard 50/50s, double-ups

// Balanced (default)
{ optimizer: { floorPointsMinimum: 70 } }
// Expected lineup: 130-140 projection, 70-75 floor
// Use for: Most cash games

// Aggressive (higher ceiling)
{ optimizer: { floorPointsMinimum: 60 } }
// Expected lineup: 130-145 projection, 60-65 floor
// Use for: Heads-up, confident in projections

// Very aggressive (risky)
{ optimizer: { floorPointsMinimum: 50 } }
// Expected lineup: 130-150 projection, 50-55 floor
// Use for: Not recommended for true cash games
```

### Pre-Filtering Tuning

```javascript
// Aggressive filtering (smaller player pool, faster)
{
  optimizer: {
    minPlayerFloorValue: 0.15,  // Default: 0.10
    excludeFadeTier: true,
    minCashScore: 50  // Custom: only include if cash_score >= 50
  }
}

// Relaxed filtering (larger player pool, more options)
{
  optimizer: {
    minPlayerFloorValue: 0.08,
    excludeFadeTier: false,  // Include FADE tier
  }
}
```

### Stud Constraint Tuning

```javascript
// Force more studs
{
  optimizer: {
    minHighSalaryPlayers: 3,  // At least 3 players >= $25
    minHighSalaryThreshold: 25
  }
}

// Raise stud threshold
{
  optimizer: {
    minHighSalaryPlayers: 2,
    minHighSalaryThreshold: 28  // At least 2 players >= $28
  }
}

// Remove stud constraint
{
  optimizer: {
    minHighSalaryPlayers: 0  // No minimum studs
  }
}
```

## Performance Tuning

### Optimization Time

**Typical Performance**:
```
Player pool: 400 players
Constraints: Standard
Locked players: 0-2
Time: 500-1000ms
```

**Factors Affecting Speed**:
1. **Player pool size**: 200 players = ~200ms, 600 players = ~2000ms
2. **Locked players**: Each lock adds ~100ms
3. **Constraint complexity**: More constraints = slower
4. **Constraint relaxation**: If relaxation occurs, add 500-1000ms per attempt

### Optimizing for Speed

**1. Pre-filter aggressively**:
```javascript
const filtered = players.filter(p =>
  p.cash_score >= 45 &&
  p.floor_value >= 0.12 &&
  p.projected_points >= 8
);
```

**2. Increase floor value minimum**:
```javascript
{ optimizer: { minPlayerFloorValue: 0.12 } }
// Reduces player pool by ~30%
```

**3. Exclude FADE tier**:
```javascript
{ optimizer: { excludeFadeTier: true } }
// Reduces player pool by ~40-50%
```

**4. Limit locked players**:
```
1-2 locked: Fast (~500ms)
3-4 locked: Moderate (~1000ms)
5+ locked: Slow (~2000ms+)
```

### Memory Usage

**Typical Memory**:
```
Player data: ~2-5 MB
LP model: ~1-3 MB
HiGHS solver: ~5-10 MB
Total: ~10-20 MB
```

**Large slates** (600+ players):
- Player data: ~10 MB
- Total: ~25-30 MB

**WebAssembly considerations**:
- HiGHS WASM is loaded once per session
- Subsequent optimizations reuse loaded solver
- First optimization: ~1-2 second load time
- Subsequent: < 1 second

## API Reference

### LineupOptimizer.optimizeV2

```typescript
async function optimizeV2(
  players: Array<Player>,
  constraints?: Partial<Constraints>,
  lockedPlayers?: Array<LockedPlayer>
): Promise<OptimizationResult>
```

**Parameters**:
- `players`: Array of player objects (after merge, enrichment, scoring)
- `constraints`: Optional constraint overrides
- `lockedPlayers`: Optional array of players to lock

**Returns**:
```typescript
{
  lineup: Player[],           // Array of 9 players
  stats: LineupStats,         // Statistics
  warnings: Warning[],        // Constraint warnings
  method: 'ilp',              // Optimization method
  explanation: Explanation[], // Selection reasoning
  fragility: Fragility        // Risk assessment
}
```

**Example**:
```javascript
const result = await LineupOptimizer.optimizeV2(
  processedData,
  { optimizer: { floorPointsMinimum: 80 } },
  [{ name: 'Patrick Mahomes', position: 'QB', team: 'KC' }]
);
```

### LineupOptimizer.generateLineupsV2

```typescript
async function generateLineupsV2(
  players: Array<Player>,
  count?: number,
  constraints?: Partial<Constraints>,
  lockedPlayers?: Array<LockedPlayer>
): Promise<Array<OptimizationResult>>
```

**Parameters**:
- `players`: Array of player objects
- `count`: Number of lineups (currently returns 1)
- `constraints`: Optional constraint overrides
- `lockedPlayers`: Optional locked players

**Returns**: Array of optimization results

**Note**: Currently generates only 1 lineup. Multi-lineup generation requires additional uniqueness constraints.

### LineupOptimizer.calculateLineupStats

```typescript
function calculateLineupStats(
  lineup: Array<Player>,
  constraints?: Partial<Constraints>
): LineupStats
```

**Parameters**:
- `lineup`: Array of 9 players
- `constraints`: Optional (for salary cap)

**Returns**:
```typescript
{
  totalSalary: number,
  salaryRemaining: number,
  totalProjected: number,
  totalProjection: number,  // Alias
  totalFloor: number,
  avgCashScore: number,
  avgFloorValue: number
}
```

### LineupEvaluator

```typescript
class LineupEvaluator {
  constructor(lineup: Player[], allPlayers: Player[])

  getStats(): LineupStats
  getFragilityScore(): Fragility
  explainSelections(): Explanation[]
}
```

**Methods**:
- `getStats()`: Calculate lineup statistics
- `getFragilityScore()`: Assess lineup risk
- `explainSelections()`: Explain each player selection

**Example**:
```javascript
const evaluator = new LineupEvaluator(result.lineup, processedData);
const fragility = evaluator.getFragilityScore();
console.log(fragility.rating);  // 'Excellent', 'Good', 'Fair', or 'Risky'
```

### ConstraintValidator

```typescript
class ConstraintValidator {
  constructor(constraints?: Partial<Constraints>)

  validateLineup(lineup: Player[]): ValidationResult
  isValid(lineup: Player[]): boolean
}
```

**Methods**:
- `validateLineup()`: Full validation with errors and warnings
- `isValid()`: Quick boolean check

**Example**:
```javascript
const validator = new ConstraintValidator();
const validation = validator.validateLineup(lineup);

if (!validation.valid) {
  console.error('Errors:', validation.errors);
}
if (validation.warnings.length > 0) {
  console.warn('Warnings:', validation.warnings);
}
```

## Related Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) - System architecture and data flow
- [SCORING_SYSTEM.md](SCORING_SYSTEM.md) - Detailed scoring formulas and examples
- [README.md](README.md) - User guide and quickstart
