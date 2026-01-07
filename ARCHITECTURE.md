# DFS Optimizer Architecture

## Overview

This document describes the architecture of the Yahoo NFL DFS Lineup Optimizer. The system uses Integer Linear Programming (ILP) for professional-grade cash-game optimization.

## Directory Structure

```
src/
├── config/
│   └── CashGameConfig.js      # Centralized configuration (single source of truth)
├── models/
│   ├── CashPlayer.js          # Enhanced player model with uncertainty
│   └── PlayerFactory.js       # Factory for creating CashPlayer instances
├── scoring/
│   └── CashScoreCalculator.js # Scoring formula with role stability
├── optimizer/
│   ├── ILPOptimizer.js        # ILP-based optimal lineup generation
│   ├── OptimizerFactory.js    # Factory for creating optimizers
│   ├── ConstraintValidator.js # Unified constraint checking
│   └── LineupEvaluator.js     # Lineup analysis and sensitivity
├── data/
│   ├── DataEnricher.js        # Role stability enrichment
│   └── ActiveStatusChecker.js # Active status verification
├── utils/
│   ├── LineupOptimizer.js     # V2 API facade for lineup optimization
│   ├── DataMerger.js          # Merge data from multiple sources
│   ├── DataProcessors.js      # Data processing utilities
│   ├── DataUtils.js           # General data utilities
│   ├── FileProcessor.js       # File upload handling
│   ├── ExcelExporter.js       # Excel export functionality
│   ├── SlateAnalysis.js       # Slate analysis and grading
│   └── Logger.js              # Logging utilities
└── components/
    ├── LineupDisplay.jsx      # UI with optimizer controls
    ├── TopPlaysPanel.jsx      # Top plays analysis panel
    └── UIComponents.jsx       # Shared UI components
```

## Key Components

### 1. Centralized Configuration (`CashGameConfig.js`)

All optimization constants, weights, and thresholds are defined in a single file:

```javascript
import { CASH_GAME_CONFIG } from './config/CashGameConfig.js';

// Access any configuration value
const salaryCap = CASH_GAME_CONFIG.salaryCap;  // 200
const weights = CASH_GAME_CONFIG.cashScoreWeights;  // { floorValue: 40, ... }
```

### 2. Enhanced Player Model (`CashPlayer.js`)

The `CashPlayer` class provides:
- **Projection Uncertainty**: Low/high estimates, statistical floor
- **Role Stability Metrics**: Snap %, volatility, target/touch share
- **Derived Scores**: Value, floor value, cash score, tier

```javascript
import { CashPlayer } from './models/CashPlayer.js';

const player = new CashPlayer(rawPlayerData);
console.log(player.roleStabilityScore);  // 0-1 scale
console.log(player.projectionFloor);     // 5th percentile projection
```

### 3. Scoring Formula (`CashScoreCalculator.js`)

The cash score incorporates role stability:

| Component | Weight | Description |
|-----------|--------|-------------|
| Floor Value | 40% | Floor points per dollar |
| Role Stability | 25% | Snap %, consistency |
| Value | 25% | Projection per dollar |
| Projection Floor | 8% | True 5th percentile |
| Matchup | 2% | Tie-breaker only |

```javascript
import { CashScoreCalculator } from './scoring/CashScoreCalculator.js';

const calculator = new CashScoreCalculator(players);
const score = calculator.calculateCashScore(player);
```

### 4. ILP Optimizer (`ILPOptimizer.js`)

Uses the HiGHS solver for provably optimal lineup generation:

```javascript
import { ILPOptimizer } from './optimizer/ILPOptimizer.js';

const optimizer = new ILPOptimizer(players);
const lineup = await optimizer.optimize(lockedPlayers);
```

**Constraints modeled:**
- Salary cap ($200)
- Position requirements (1 QB, 2+ RB, 3+ WR, 1+ TE, 1 DEF)
- Team diversity (max 3 from same team)
- Offense vs opposing DEF blocking

### 5. Constraint Validator (`ConstraintValidator.js`)

Unified validation with both errors and warnings:

```javascript
import { ConstraintValidator } from './optimizer/ConstraintValidator.js';

const validator = new ConstraintValidator();
const result = validator.validateLineup(lineup);
// { valid: true, errors: [], warnings: [...] }
```

### 6. Lineup Evaluator (`LineupEvaluator.js`)

Provides analysis and sensitivity testing:

```javascript
import { LineupEvaluator } from './optimizer/LineupEvaluator.js';

const evaluator = new LineupEvaluator(lineup, allPlayers);
const stats = evaluator.getStats();
const fragility = evaluator.getFragilityScore();
const explanations = evaluator.explainSelections();
```

## API Usage

### V2 API

```javascript
import { LineupOptimizer } from './utils/LineupOptimizer.js';

// Single lineup
const result = await LineupOptimizer.optimizeV2(
  processedData,
  {},          // constraints override
  []           // locked players
);

// Multiple lineups
const lineups = await LineupOptimizer.generateLineupsV2(
  processedData,
  3,           // count
  {},          // constraints
  []           // locked players
);

// Calculate lineup statistics
const stats = LineupOptimizer.calculateLineupStats(lineup);
```

## Data Flow

```
Raw Data (Yahoo, PFR, FantasyPros)
          ↓
    DataMerger
          ↓
    DataEnricher  ←-- adds role stability metrics
          ↓
    PlayerFactory ←-- creates CashPlayer instances
          ↓
    CashScoreCalculator ←-- calculates cash scores
          ↓
    ILPOptimizer
          ↓
    ConstraintValidator
          ↓
    LineupEvaluator
          ↓
    Final Lineup with stats, warnings, explanations
```

## Configuration Reference

See `CashGameConfig.js` for all configurable values:

- `salaryCap`: 200
- `maxSalaryRemaining`: 5
- `cashScoreWeights`: Weights with role stability
- `legacyCashScoreWeights`: Old 55/43/2 weights (for backwards compatibility)
- `tiers`: LOCK (0.28), CORE (0.20), FRINGE (0.15)
- `correlation`: Team diversity, offense vs DEF
- `optimizer`: ILP timeout settings

## Testing

```bash
npm test
```

Key test files:
- `ILPOptimizer.test.js`: Optimizer correctness
- `CashScoreCalculator.test.js`: Scoring formula
- `FileProcessor.test.js`: File processing
