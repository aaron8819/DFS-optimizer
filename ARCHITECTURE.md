# System Architecture

This document describes the technical architecture of the Yahoo DFS Optimizer, including data flow, module responsibilities, and key design decisions.

## Table of Contents

- [System Overview](#system-overview)
- [Architecture Principles](#architecture-principles)
- [Data Flow Pipeline](#data-flow-pipeline)
- [Module Organization](#module-organization)
- [Key Components](#key-components)
- [Design Decisions](#design-decisions)
- [Extension Points](#extension-points)

## System Overview

The Yahoo DFS Optimizer is a React-based application that generates optimal NFL DFS cash-game lineups using Integer Linear Programming (ILP) optimization. The system integrates multiple data sources, calculates sophisticated scoring metrics, and produces provably optimal lineups subject to salary and roster constraints.

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         React UI Layer                          │
│                    (YahooDFS_Modular.jsx)                      │
└───────────────────────┬─────────────────────────────────────────┘
                        │
                        ▼
┌─────────────────────────────────────────────────────────────────┐
│                      Data Pipeline                              │
│  ┌──────────┐  ┌──────────┐  ┌─────────────┐  ┌─────────────┐ │
│  │  File    │→ │  Data    │→ │    Data     │→ │  Player     │ │
│  │Processor │  │  Merger  │  │  Enricher   │  │  Factory    │ │
│  └──────────┘  └──────────┘  └─────────────┘  └─────────────┘ │
└───────────────────────────┬─────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                    Scoring System                               │
│  ┌──────────────────────────────────────────────────────────┐  │
│  │              CashScoreCalculator                         │  │
│  │  • Floor Value (40%)    • Role Stability (25%)          │  │
│  │  • Value (25%)          • Projection Floor (8%)         │  │
│  │  • Matchup (2%)                                         │  │
│  └──────────────────────────────────────────────────────────┘  │
└───────────────────────────┬─────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│                  Optimization Engine                            │
│  ┌────────────┐  ┌──────────────┐  ┌────────────────────────┐ │
│  │    ILP     │→ │  Constraint  │→ │     Lineup            │ │
│  │ Optimizer  │  │  Validator   │  │    Evaluator          │ │
│  │  (HiGHS)   │  └──────────────┘  └────────────────────────┘ │
│  └────────────┘                                                │
└─────────────────────────────────────────────────────────────────┘
```

## Architecture Principles

### 1. Separation of Concerns

Each module has a single, well-defined responsibility:
- **Data Processing**: File parsing, data merging, enrichment
- **Scoring**: Metric calculation and scoring algorithms
- **Optimization**: Constraint management and lineup generation
- **Validation**: Constraint checking and lineup evaluation
- **UI**: User interaction and visualization

### 2. Centralized Configuration

All constants, weights, and thresholds are defined in `src/config/CashGameConfig.js`:
- Single source of truth for system parameters
- Easy tuning without code changes
- Consistency across all modules

### 3. Immutability

Data transformations use immutable patterns:
- Spread operators for object copying
- No direct mutation of input data
- Predictable data flow

### 4. Factory Pattern

Object creation is centralized in factory classes:
- `PlayerFactory`: Creates `CashPlayer` instances
- `OptimizerFactory`: Creates optimizer instances
- Consistent object initialization

### 5. Progressive Enhancement

Data flows through enrichment stages:
1. **Raw Data**: CSV/Excel uploads
2. **Merged Data**: Combined data sources
3. **Enriched Data**: Role stability metrics, game script adjustments
4. **Scored Data**: Cash scores and tiers
5. **Optimized Data**: Selected lineup with explanations

## Data Flow Pipeline

### Phase 1: Data Upload & Parsing

```
User Uploads → FileProcessor → Raw Data Arrays
    ↓
Required:
  • Yahoo Salaries (salary, position, team, opponent)
  • PFR Season Stats (games, yards, TDs, fantasy points)
  • FantasyPros Projections (QB/RB/WR/TE/DST)

Optional:
  • Weekly Performance (last 4 games)
  • Snap Counts (season & recent)
  • Defense Rankings (points allowed by position)
  • Vegas Lines (spread, totals)
  • Red Zone Stats (RZ touches, targets, TDs)
```

**Key File**: `src/utils/FileProcessor.js`
- Parses Excel/CSV files using XLSX library
- Handles multiple file formats and column name variations
- Detects position-specific files (FantasyPros, Red Zone)

### Phase 2: Data Merging

```
Raw Data Arrays → DataMerger → Merged Player Objects
    ↓
Merging Logic:
  1. Normalize player names (remove suffixes, lowercase)
  2. Match Yahoo → PFR by normalized name
  3. Match Yahoo → FantasyPros by normalized name
  4. Lookup Vegas data by team
  5. Lookup defense rankings by opponent
  6. Lookup snap counts by player name
  7. Lookup weekly stats by player name
```

**Key File**: `src/utils/DataMerger.js`

**Name Normalization**: Critical for matching across data sources
- Remove Jr., Sr., III, etc.
- Convert to lowercase
- Handle defense team name variations

**Projection Priority**:
```javascript
// CRITICAL: Only use FantasyPros projections
if (player in FantasyPros) {
  projection = FantasyPros[player].fpts
} else {
  projection = 0  // NO fallback to historical stats
}
```

This prevents injured/inactive players from receiving projections based on old season data.

### Phase 3: Data Enrichment

```
Merged Data → DataEnricher → Enriched Player Objects
    ↓
Enrichment Stages:
  1. Red Zone Data Integration
  2. Game Script Floor Adjustments
  3. Role Stability Metrics
  4. Uncertainty Modeling
  5. Trend Analysis
```

**Key File**: `src/data/DataEnricher.js`

#### 3.1 Role Stability Metrics

```javascript
role_stability_score = (
  snap_stability * 0.45 +
  consistency * 0.30 +
  performance_trend * 0.125 +
  snap_trend * 0.125
)
```

**Components**:
- **Snap Stability**: Variance between season and recent snap %
- **Consistency**: Inverse of performance volatility (min/avg ratio)
- **Performance Trend**: Weekly scoring direction (up/down/flat)
- **Snap Trend**: Recent snap % changes (emerging/declining)

**Missing Data Handling**: Players without snap/usage data receive penalties:
- `snap_stability = 0.25` (low - risky)
- `role_volatility = 0.70` (high - unpredictable)
- Exception: High-projection players (≥10 pts) get neutral scores (returning starters)

#### 3.2 Game Script Adjustments

Adjusts **floor multipliers** (not projections) based on Vegas data:

```javascript
adjusted_floor = base_floor_multiplier + game_script_boost
// Capped at 0.85 (max 85% floor)
```

**Boost Types**:
1. **RB Favored** (+0-8%): Team favored by 3+ points
2. **Passing Underdog** (+0-5%): Team underdog by 3+ points (QB/WR/TE)
3. **Team Total** (±5%): Implied team scoring (vs 22.5 baseline)
4. **Defense Opponent** (±8%): Opponent's implied scoring (lower = better for DEF)

**Key Insight**: Game script affects consistency (floor), not expected value (projection).

#### 3.3 Uncertainty Modeling

Calculates projection ranges using position-specific standard deviations:

```javascript
base_stddev = {
  QB: 25%, RB: 35%, WR: 40%, TE: 35%, DEF: 45%
}

adjusted_stddev = base_stddev * opponent_factor * volatility_factor

projection_low  = projection - (1.0 * adjusted_stddev)
projection_high = projection + (1.0 * adjusted_stddev)
projection_floor = projection - (1.645 * adjusted_stddev)  // 5th percentile
```

**Adjustments**:
- Tough matchups (top-5 defense): +15% variance
- Easy matchups (bottom-5): -10% variance
- High role volatility: up to +20% variance

### Phase 4: Scoring

```
Enriched Data → CashScoreCalculator → Scored Player Objects
    ↓
Score Components:
  • floor_value = floor_points / salary
  • value = projected_points / salary
  • cash_score = weighted combination (0-100)
  • cash_tier = LOCK/CORE/FRINGE/FADE
```

**Key File**: `src/scoring/CashScoreCalculator.js`

**Cash Score Formula**:
```javascript
cash_score = (
  floor_value_scaled * 40% +
  role_stability * 25% +
  value_scaled * 25% +
  projection_floor_scaled * 8% +
  matchup_scaled * 2%
) * 100
```

**Tier Thresholds** (based on floor_value):
- **LOCK**: ≥0.28 (top ~10%)
- **CORE**: ≥0.20 (top ~25%)
- **FRINGE**: ≥0.15 (median)
- **FADE**: <0.15 (avoid in cash)

### Phase 5: Player Model Creation

```
Scored Data → PlayerFactory → CashPlayer Instances
    ↓
CashPlayer Model:
  • Encapsulates all player data
  • Provides calculation methods
  • Immutable once created
```

**Key Files**:
- `src/models/PlayerFactory.js`
- `src/models/CashPlayer.js`

The `CashPlayer` class provides:
- Consistent property accessors
- Game environment score calculation
- Floor point calculation with adjustments
- JSON serialization for API compatibility

### Phase 6: Optimization

```
CashPlayer[] → ILPOptimizer → Optimal Lineup
    ↓
Optimization Method:
  • Integer Linear Programming (HiGHS solver)
  • Maximize: Σ(projected_points × x[i])
  • Subject to: constraints
```

**Key Files**:
- `src/optimizer/ILPOptimizer.js`
- `src/optimizer/OptimizerFactory.js`

#### ILP Formulation

**Decision Variables**:
```
x[i] ∈ {0, 1}  for each player i
x[i] = 1 if player i is selected, 0 otherwise
```

**Objective Function**:
```
Maximize: Σ(projected_points[i] × x[i])
```

**Constraints**:

1. **Floor Safety**:
   ```
   Σ(floor_points[i] × x[i]) ≥ 70
   ```

2. **Salary Cap**:
   ```
   Σ(salary[i] × x[i]) ≤ 200
   ```

3. **Minimum Salary** (use the cap):
   ```
   Σ(salary[i] × x[i]) ≥ 195
   ```

4. **High Salary Players** (at least 2 "studs"):
   ```
   Σ(x[i] : salary[i] ≥ 25) ≥ 2
   ```

5. **Position Requirements**:
   ```
   QB = 1
   2 ≤ RB ≤ 3
   3 ≤ WR ≤ 4
   1 ≤ TE ≤ 2
   DEF = 1
   Total = 9
   ```

6. **Team Diversity**:
   ```
   Σ(x[i] : team[i] = t) ≤ 3  for all teams t
   ```

**Constraint Relaxation**: If optimization fails, constraints are progressively relaxed:
1. Reduce floor minimum (70 → 60 → 50 → 40)
2. Remove minimum salary constraint
3. Remove high-salary player constraint

### Phase 7: Validation & Evaluation

```
Lineup → ConstraintValidator → Validation Result
      → LineupEvaluator → Stats & Explanations
    ↓
Outputs:
  • Constraint errors (hard violations)
  • Warnings (soft concerns)
  • Lineup statistics
  • Fragility score
  • Selection explanations
```

**Key Files**:
- `src/optimizer/ConstraintValidator.js`
- `src/optimizer/LineupEvaluator.js`

#### Fragility Score

Measures lineup risk (lower is better):

```javascript
score = 0

// Over-concentration on top players
if (top_2_projection > 45%) score += 20
if (top_2_projection > 50%) score += 20

// Risky players
score += FADE_count * 15
score += FRINGE_count * 5
score -= LOCK_count * 5

rating = score ≤ 10 ? "Excellent" :
         score ≤ 25 ? "Good" :
         score ≤ 40 ? "Fair" : "Risky"
```

#### Selection Explanations

For each player, the evaluator provides:
- Why they were selected (tier, floor, matchup, value)
- Projection difference vs next best at position
- Cash score percentile vs position
- Alternative player options

## Module Organization

### Configuration Layer
```
src/config/
└── CashGameConfig.js       # Single source of truth for all constants
```

**Purpose**: Centralized parameter management
- Salary constraints
- Roster structure
- Scoring weights
- Floor multipliers
- Game script adjustments
- Tier thresholds

### Data Layer
```
src/data/
├── DataEnricher.js         # Role stability, game script, trends
└── ActiveStatusChecker.js  # Injury status verification (placeholder)
```

**Purpose**: Data enrichment and transformation
- Add calculated metrics
- Integrate supplementary data
- Apply adjustments and boosts

### Models Layer
```
src/models/
├── CashPlayer.js           # Enhanced player model
└── PlayerFactory.js        # Player instance creation
```

**Purpose**: Domain model representation
- Encapsulate player data
- Provide calculation methods
- Ensure data consistency

### Scoring Layer
```
src/scoring/
└── CashScoreCalculator.js  # V2 scoring with role stability
```

**Purpose**: Metric calculation
- Floor value, value, cash score
- Data-aware scaling (normalization)
- Batch scoring operations

### Optimizer Layer
```
src/optimizer/
├── ILPOptimizer.js         # HiGHS-based optimization
├── OptimizerFactory.js     # Optimizer creation
├── ConstraintValidator.js  # Lineup validation
└── LineupEvaluator.js      # Lineup analysis
```

**Purpose**: Lineup generation and evaluation
- Optimal lineup selection
- Constraint enforcement
- Quality assessment

### Utils Layer
```
src/utils/
├── FileProcessor.js        # File parsing
├── DataMerger.js          # Data source integration
├── DataProcessors.js      # Specialized processors
├── ExcelExporter.js       # Excel output
├── LineupOptimizer.js     # Public API facade
└── Logger.js              # Logging utility
```

**Purpose**: Supporting utilities
- I/O operations
- Data transformation
- Logging and debugging

### Component Layer
```
src/components/
├── LineupDisplay.jsx       # Optimizer UI
├── UIComponents.jsx        # Upload cards, stats
└── TopPlaysPanel.jsx       # Top players display
```

**Purpose**: React UI components
- User interaction
- Data visualization
- State management

## Key Components

### ILPOptimizer

**Responsibility**: Generate provably optimal lineups using Integer Linear Programming

**Key Methods**:
- `constructor(players, constraints, lockedPlayers)`: Initialize with player pool
- `async initialize()`: Load HiGHS WASM solver
- `async optimize(lockedPlayers)`: Solve optimization problem
- `_buildModel(lockedPlayers, overrides)`: Generate LP model string
- `_tryOptimizeWithRelaxedConstraints(lockedPlayers)`: Fallback with relaxation

**Design Choice**: ILP over Greedy
- **Pro**: Provably optimal solution (not just "good enough")
- **Pro**: Handles complex constraint interactions
- **Pro**: Consistent results (deterministic)
- **Con**: Requires external solver (HiGHS)
- **Con**: Slower than greedy (but < 1 second for typical problem)

**Constraint Handling**:
- Hard constraints: Enforced in LP formulation
- Soft constraints: Applied via filtering before optimization
- Locked players: Preserved through filtering and LP equality constraints

### DataEnricher

**Responsibility**: Add role stability, game script adjustments, and trend analysis

**Key Methods**:
- `static enrich(mergedData, snapCounts, weeklyData, redZoneData)`: Main enrichment
- `static calculateAdjustedFloorPoints(player)`: Floor with game script
- `static calculateGameEnvironmentScore(player)`: Composite situation score
- `static _calculateAdjustedUncertainty(player)`: Dynamic stddev calculation

**Enrichment Pipeline**:
1. Red zone data integration
2. Game script floor adjustments
3. Snap stability calculation
4. Role volatility calculation
5. Trend analysis (weekly performance & snap counts)
6. Combined role stability score
7. Uncertainty adjustments
8. Projection ranges (low/high/floor)

**Performance Considerations**:
- Single-pass enrichment (all metrics calculated in one iteration)
- Shared data context for consistent scaling
- Comprehensive logging for debugging

### CashScoreCalculator

**Responsibility**: Calculate cash game scores with data-aware scaling

**Key Methods**:
- `constructor(players)`: Initialize with data context
- `calculateCashScore(player)`: V2 scoring formula
- `calculateAllScores(player)`: All metrics for a player
- `calculateBatchScores(players)`: Efficient batch processing

**Data-Aware Scaling**:
```javascript
// Calculate ranges across all players
floorValueRange = { min, max }
valueRange = { min, max }
projectionFloorRange = { min, max }

// Scale individual player to 0-1
scaled = (value - min) / (max - min)
```

This ensures scores are relative to the current player pool, not absolute thresholds.

### ConstraintValidator

**Responsibility**: Validate lineups against roster and salary constraints

**Validation Types**:
- **Errors**: Hard constraint violations (lineup is invalid)
  - Salary cap exceeded
  - Position requirements not met
  - Roster size incorrect
  - Team diversity violated

- **Warnings**: Soft concerns (lineup is valid but risky)
  - Low snap % players
  - FRINGE/FADE tier players
  - High role volatility
  - Excessive salary remaining

**Usage**:
```javascript
const validator = new ConstraintValidator(constraints)
const result = validator.validateLineup(lineup)

if (!result.valid) {
  console.error(result.errors)  // Show errors
}
if (result.warnings.length > 0) {
  console.warn(result.warnings)  // Show warnings
}
```

### LineupEvaluator

**Responsibility**: Analyze lineup quality and explain player selections

**Key Methods**:
- `getStats()`: Calculate lineup statistics
- `getFragilityScore()`: Assess lineup risk
- `explainSelections()`: Provide selection reasoning

**Fragility Analysis**:
- Top-heavy detection (over-reliance on 2 players)
- Tier distribution (count of LOCK/CORE/FRINGE/FADE)
- Risk scoring (lower is better)

**Selection Explanations**:
- Why each player was chosen
- Comparison to alternatives
- Percentile ranking by position
- Projection differential vs next best

## Design Decisions

### 1. Why ILP Optimization?

**Decision**: Use Integer Linear Programming instead of greedy algorithms

**Rationale**:
- **Optimality**: ILP guarantees the best possible lineup (greedy does not)
- **Constraints**: ILP naturally handles complex constraint interactions
- **Consistency**: Same input always produces same output (deterministic)
- **Explainability**: Can explain why specific players were selected

**Trade-offs**:
- Requires external solver (HiGHS WebAssembly)
- Slightly slower than greedy (but still < 1 second)
- More complex implementation

### 2. Why Separate Floor from Projection?

**Decision**: Optimize projection subject to floor constraint, not a combined "cash score"

**Rationale**:
- **Theoretical soundness**: Floor is a constraint, not part of the objective
- **Interpretability**: Clear separation of "maximize upside" vs "ensure safety"
- **Flexibility**: Can adjust floor threshold independently
- **Alignment**: Matches how DFS players think ("need at least 110 points to cash")

**Old Approach** (less sound):
```javascript
Maximize: Σ(cash_score[i] × x[i])
// Where cash_score mixes projection, floor, and matchup
```

**New Approach** (preferred):
```javascript
Maximize: Σ(projected_points[i] × x[i])
Subject to: Σ(floor_points[i] × x[i]) ≥ 70
```

### 3. Why Penalize Missing Data?

**Decision**: Players without snap/usage data receive penalty scores (not neutral)

**Rationale**:
- **Risk aversion**: Missing data indicates uncertainty, which is bad for cash games
- **Data availability**: Most relevant players have snap data
- **Signal**: Absence of snap data often means low/unpredictable usage
- **Exception**: High-projection players (≥10 pts) get neutral scores (returning starters)

**Implementation**:
```javascript
if (no_snap_data) {
  if (projection >= 10) {
    snap_stability = 0.50  // Neutral (returning starter)
  } else {
    snap_stability = 0.25  // Penalty (unknown player)
  }
}
```

### 4. Why Game Script Adjusts Floor, Not Projection?

**Decision**: Vegas data adjusts floor multipliers, not projections

**Rationale**:
- **FantasyPros already includes Vegas**: Projections account for game environment
- **Avoid double-counting**: Don't want to boost projection AND floor for same reason
- **Theoretical basis**: Game script affects consistency, not expected value
  - Favorable game script → more predictable (higher floor)
  - Unfavorable game script → more variance (lower floor)

**Example**:
```javascript
RB on 7-point favorite:
  projection = 15.0  // Unchanged (FantasyPros already factored this in)
  floor_multiplier = 0.65 + 0.05 = 0.70  // Boosted (safer game script)
  floor_points = 15.0 × 0.70 = 10.5
```

### 5. Why No QB Stacking Constraint?

**Decision**: Removed constraint preventing QB + 2+ pass catchers from same team

**Rationale**:
- **Correlation is positive**: If QB scores well, pass catchers likely do too
- **Reduces variance**: Correlated players move together (good for cash)
- **Not GPP**: In tournaments, stacking is risky. In cash, it's actually safer.
- **Empirical evidence**: Top cash game lineups often feature stacks

**Previous Constraint** (removed):
```javascript
Σ(x[i] : team[i] = QB_team AND position[i] ∈ {WR, TE}) ≤ 2
```

### 6. Why Factory Pattern for Players?

**Decision**: Use `PlayerFactory` to create `CashPlayer` instances

**Rationale**:
- **Consistency**: All players created with same initialization logic
- **Encapsulation**: Creation complexity hidden from consumers
- **Testability**: Easy to mock for testing
- **Batch operations**: Can create and score all players in one call

**Usage**:
```javascript
const cashPlayers = PlayerFactory.createPlayers(rawData)
// Returns fully-initialized CashPlayer instances with all scores
```

## Extension Points

### Adding New Data Sources

To add a new data source (e.g., PFF grades, target share):

1. **Add processor in `FileProcessor.js`**:
   ```javascript
   static async processPFFGrades(file) {
     const data = await this.readExcelFile(file)
     return this.parsePFFData(data)
   }
   ```

2. **Update `DataMerger.js` to include new data**:
   ```javascript
   mergePlayerData(...existing, pffGrades) {
     const pffStats = pffGrades[normalizedName] || {}
     return {
       ...existingFields,
       pff_grade: pffStats.grade || 0
     }
   }
   ```

3. **Add enrichment in `DataEnricher.js`** (if needed):
   ```javascript
   const pffBoost = player.pff_grade > 85 ? 0.03 : 0
   ```

4. **Update scoring in `CashScoreCalculator.js`** (if needed):
   ```javascript
   cashScore += (pffGrade / 100) * weights.pffGrade
   ```

### Adding New Constraints

To add a new optimization constraint:

1. **Add to `CashGameConfig.js`**:
   ```javascript
   export const CASH_GAME_CONFIG = {
     correlation: {
       maxSameTeam: 3,
       maxOponnentStack: 4  // NEW
     }
   }
   ```

2. **Implement in `ILPOptimizer._buildModel()`**:
   ```javascript
   // Opponent stacking constraint
   const opponents = this._getUniqueOpponents()
   opponents.forEach(opp => {
     const oppIndices = this._getOpponentIndices(opp)
     if (oppIndices.length > maxOpponentStack) {
       model += ` opp_${opp}: ${oppIndices.map(i => `x${i}`).join(' + ')} <= ${maxOpponentStack}\n`
     }
   })
   ```

3. **Add validation in `ConstraintValidator._checkOpponentStack()`**:
   ```javascript
   _checkOpponentStack(lineup) {
     const oppCounts = {}
     lineup.forEach(p => {
       oppCounts[p.opponent] = (oppCounts[p.opponent] || 0) + 1
     })
     const maxCount = Math.max(...Object.values(oppCounts))
     if (maxCount > this.constraints.correlation.maxOpponentStack) {
       return { type: 'OPPONENT_STACK', message: '...' }
     }
     return null
   }
   ```

### Adding New Scoring Components

To add a new component to the cash score:

1. **Add weight to `CashGameConfig.js`**:
   ```javascript
   cashScoreWeights: {
     floorValue: 35,        // Reduced from 40%
     roleStability: 25,
     value: 25,
     projectionFloor: 8,
     targetQuality: 5,      // NEW
     matchup: 2
   }
   ```

2. **Calculate metric in `DataEnricher.js`**:
   ```javascript
   const targetQuality = player.catchRate * player.depth
   enrichedPlayer.target_quality = targetQuality
   ```

3. **Add to `CashScoreCalculator.calculateCashScore()`**:
   ```javascript
   const targetQuality = player.target_quality || 0
   const scaledTargetQuality = this._scale(targetQuality, this.dataContext.targetQualityRange)

   const cashScore = (
     scaledFloorValue * (weights.floorValue / 100) +
     scaledRoleStability * (weights.roleStability / 100) +
     scaledValue * (weights.value / 100) +
     scaledProjectionFloor * (weights.projectionFloor / 100) +
     scaledTargetQuality * (weights.targetQuality / 100) +
     scaledMatchup * (weights.matchup / 100)
   ) * 100
   ```

4. **Update data context calculation**:
   ```javascript
   _calculateDataContext(players) {
     const targetQualities = validPlayers.map(p => p.target_quality)
     return {
       ...existingRanges,
       targetQualityRange: {
         min: Math.min(...targetQualities),
         max: Math.max(...targetQualities)
       }
     }
   }
   ```

## Testing Strategy

### Unit Tests

Test individual modules in isolation:
- `CashScoreCalculator.test.js`: Scoring formulas
- `ILPOptimizer.test.js`: Optimization correctness
- `FileProcessor.test.js`: File parsing

### Integration Tests

Test module interactions:
- Data pipeline: Upload → Merge → Enrich → Score
- Optimization pipeline: Score → Optimize → Validate → Evaluate

### Regression Tests

Ensure changes don't break existing functionality:
- Known player data → expected scores
- Sample lineups → validation results
- Test cases for edge cases (locked players, constraint relaxation)

## Performance Considerations

### Optimization Performance
- ILP solver typically completes in < 1 second for 400 players
- Constraint relaxation adds 2-5 attempts if needed
- Total optimization time: typically 1-3 seconds

### Data Processing Performance
- File parsing: O(n) where n = number of rows
- Data merging: O(n × m) where n = Yahoo players, m = PFR players
  - Optimized with hash maps for O(n) average case
- Enrichment: O(n) single-pass processing
- Scoring: O(n) batch processing

### UI Performance
- React rendering optimized with key props
- Large data sets (500+ players) render without lag
- File uploads processed asynchronously

## Future Architecture Improvements

1. **Modularize DataEnricher** (1,379 lines → 5 focused modules)
   - SnapAnalyzer.js
   - TrendAnalyzer.js
   - GameScriptAnalyzer.js
   - UncertaintyCalculator.js
   - RedZoneEnricher.js

2. **Add TypeScript** for better type safety and IDE support

3. **Implement Caching** for expensive calculations
   - Memoize data context calculation
   - Cache player score calculations

4. **Add Worker Thread** for optimization
   - Offload ILP solving to Web Worker
   - Keep UI responsive during optimization

5. **Improve Logging**
   - Structured logging with levels (DEBUG, INFO, WARN, ERROR)
   - Production vs development logging modes
   - Log aggregation for debugging

## Related Documentation

- [SCORING_SYSTEM.md](SCORING_SYSTEM.md) - Detailed scoring formulas and examples
- [OPTIMIZER_GUIDE.md](OPTIMIZER_GUIDE.md) - Constraint explanations and troubleshooting
- [README.md](README.md) - User guide and quickstart
