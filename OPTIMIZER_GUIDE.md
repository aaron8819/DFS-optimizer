# DFS Lineup Optimizer Guide

## Overview

The optimizer generates optimal lineups for Yahoo NFL DFS cash games using Integer Linear Programming (ILP) for provably optimal lineup generation.

## Quick Start

### Using the UI

1. Upload required data files (Yahoo salaries, PFR stats, FantasyPros projections)
2. Optionally upload enrichment data (weekly performance, snap counts, Vegas lines)
3. Go to the Lineup Optimizer panel
4. Optionally lock players
5. Click "Generate Lineups"

### Using the API

```javascript
import { LineupOptimizer } from './utils/LineupOptimizer.js';

const result = await LineupOptimizer.optimizeV2(
  processedData,    // merged player data
  {},               // constraint overrides
  []                // locked players
);

console.log(result.lineup);      // Array of players
console.log(result.stats);       // Lineup statistics
console.log(result.warnings);    // Constraint warnings
console.log(result.fragility);   // Fragility analysis
console.log(result.explanation); // Why each player was selected
```

## ILP Optimizer

### How It Works

The ILP optimizer models lineup selection as a mathematical optimization problem with a **projection-maximizing objective** and a **floor safety constraint**.

**Objective**: Maximize total projected points
```
Maximize: Σ(projected_points[i] × x[i])
```

**Decision Variables**: Binary variable x[i] for each player (1 = selected, 0 = not)

**Key Constraints**:

| Constraint | Formula | Purpose |
|------------|---------|---------|
| **Floor Safety** | Σ(floor_points[i] × x[i]) ≥ 85 | Ensures minimum floor for cash games |
| Salary Cap | Σ(salary[i] × x[i]) ≤ 200 | Yahoo salary limit |
| QB Count | Σ(x[i] where pos=QB) = 1 | Exactly one QB |
| DEF Count | Σ(x[i] where pos=DEF) = 1 | Exactly one DEF |
| RB Count | 2 ≤ Σ(x[i] where pos=RB) ≤ 3 | 2-3 RBs |
| WR Count | 3 ≤ Σ(x[i] where pos=WR) ≤ 4 | 3-4 WRs |
| TE Count | 1 ≤ Σ(x[i] where pos=TE) ≤ 2 | 1-2 TEs |
| Team Size | Σ(x[i]) = 9 | Exactly 9 players |
| Team Diversity | Σ(x[i] where team=T) ≤ 3 | Max 3 per team |

### Why Projection + Floor Constraint?

This approach is more theoretically sound than maximizing a composite "cash score":

1. **Clear Objective**: Maximize actual expected points
2. **Explicit Safety**: Floor constraint directly models cash game requirements
3. **Interpretable**: Easy to understand what the optimizer is doing
4. **Tunable**: Adjust floor threshold based on slate and risk tolerance

The floor constraint ensures the lineup won't bust even if players hit their worst-case scenarios.

### Pre-Filtering

Before optimization, players are filtered:
- **Minimum floor value**: Players with floor_value < 0.10 are excluded
- **FADE tier exclusion**: Players in FADE tier are excluded by default

This reduces the solution space to only viable cash game candidates.

### Advantages

- **Optimal**: Guaranteed to find the best lineup given constraints
- **Complete**: Considers all valid lineups simultaneously
- **Configurable**: Easy to add/modify constraints
- **Fast**: HiGHS solver is highly optimized
- **Safe**: Floor constraint ensures cash game viability

## Constraints

### Roster Structure (Yahoo NFL)

| Position | Required | Maximum | Notes |
|----------|----------|---------|-------|
| QB | 1 | 1 | Exactly one |
| RB | 2 | 3 | One can be FLEX |
| WR | 3 | 4 | One can be FLEX |
| TE | 1 | 2 | One can be FLEX |
| DEF | 1 | 1 | Exactly one |
| FLEX | 1 | 1 | RB/WR/TE |
| **Total** | **9** | **9** | |

### Cash Game Constraints

| Constraint | Value | Rationale |
|------------|-------|-----------|
| Salary Cap | $200 | Yahoo standard |
| Max Same Team | 3 | Reduces correlation risk |
| Offense vs DEF | Blocked | No offense facing own DEF |

## Locked Players

Lock players to guarantee their inclusion:

```javascript
const lockedPlayers = [
  { name: 'Patrick Mahomes', position: 'QB', team: 'KC' },
  { name: 'Derrick Henry', position: 'RB', team: 'BAL' }
];

const result = await LineupOptimizer.optimizeV2(
  processedData, {}, lockedPlayers
);
```

In the UI, click on a player in "Top Players" or "Top Value Plays" to lock them.

### Position Limits for Locks

| Position | Max Locked | Notes |
|----------|------------|-------|
| QB | 1 | Only one QB slot |
| RB | 3 | 2 RB + FLEX |
| WR | 3 | 3 WR (or 4 with FLEX) |
| TE | 2 | 1 TE + FLEX |
| DEF | 1 | Only one DEF slot |

## Lineup Evaluation

### Statistics

```javascript
import { LineupEvaluator } from './optimizer/LineupEvaluator.js';

const evaluator = new LineupEvaluator(lineup, allPlayers);
const stats = evaluator.getStats();

// stats = {
//   totalSalary: 198,
//   salaryRemaining: 2,
//   totalProjection: 145.3,
//   totalFloor: 102.1,
//   avgCashScore: 72.4
// }
```

### Fragility Score

Measures how risky the lineup is:

```javascript
const fragility = evaluator.getFragilityScore();

// fragility = {
//   score: 35,           // 0-100, lower is better
//   rating: 'Moderate',  // Solid, Moderate, Elevated, High
//   tierBreakdown: { LOCK: 3, CORE: 4, FRINGE: 2, FADE: 0 }
// }
```

### Selection Explanations

```javascript
const explanations = evaluator.explainSelections();

// Returns array of:
// {
//   player: 'Patrick Mahomes',
//   position: 'QB',
//   reasons: ['Elite cash play (LOCK tier)', 'Favorable matchup (#5)'],
//   projectionDiffVsNext: 8.5,
//   alternatives: [{ name: 'Josh Allen', salary: 32, projection: 19.5 }, ...]
// }
```

## Troubleshooting

### ILP Fails to Find Solution

1. Check if locked players create infeasible constraints
2. Verify player pool has enough options at each position
3. Check salary constraints aren't too tight with locked players

### Lineups Leave Too Much Salary

1. Verify optimization is completing successfully
2. Check if high-salary players are being filtered

### Poor Lineup Quality

1. Verify data merge was successful (check console for warnings)
2. Ensure projection data is loaded
3. Check tier breakdown - too many FRINGE/FADE players indicates data issues

## Configuration

Override default constraints:

```javascript
const customConstraints = {
  salaryCap: 200,
  maxSalaryRemaining: 3,  // Stricter salary usage
  correlation: {
    maxSameTeam: 2        // Stricter team diversity
  },
  optimizer: {
    // Objective function: 'projection' (recommended) or 'cashScore'
    objective: 'projection',
    
    // Minimum total floor points for the lineup
    floorPointsMinimum: 85,
    
    // Minimum floor value for player inclusion (0.10 = 10% of salary in floor pts)
    minPlayerFloorValue: 0.10,
    
    // Exclude FADE tier players
    excludeFadeTier: true
  }
};

const result = await LineupOptimizer.optimizeV2(
  processedData, customConstraints, []
);
```

### Optimizer Settings Reference

| Setting | Default | Description |
|---------|---------|-------------|
| `objective` | `'projection'` | Objective function: `'projection'` maximizes projected points, `'cashScore'` uses composite score |
| `floorPointsMinimum` | `85` | Minimum total floor points for lineup safety |
| `minPlayerFloorValue` | `0.10` | Minimum floor_value (floor_pts/salary) for player inclusion |
| `excludeFadeTier` | `true` | Whether to exclude FADE tier players from optimization |

### Tuning the Floor Constraint

The `floorPointsMinimum` should be set based on:
- **Slate size**: Larger slates have higher cash lines
- **Risk tolerance**: Higher floor = safer but potentially lower ceiling
- **Typical cash lines**: Usually 110-130 points, so floor of 85-100 is reasonable

```javascript
// Conservative (very safe)
optimizer: { floorPointsMinimum: 95 }

// Moderate (balanced)
optimizer: { floorPointsMinimum: 85 }

// Aggressive (higher ceiling, more risk)
optimizer: { floorPointsMinimum: 75 }
```
