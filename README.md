# Yahoo DFS Builder

A React-based tool for building **Yahoo NFL DFS cash-game lineups**. It merges multiple data sources, calculates calibrated projections and cash-game metrics, and generates optimized lineups with interactive control over players and strategies.

## Features

### ILP-Based Optimization
- **Optimal Lineups**: Uses HiGHS solver for provably optimal lineup generation
- **Role Stability Scoring**: Incorporates snap %, usage consistency, and volatility
- **Fragility Analysis**: Warns about risky lineup constructions
- **Selection Explanations**: Understand why each player was selected

### Core Features
- **Multi-Source Data Merge**: Yahoo, PFR, FantasyPros, defense rankings, weekly stats, snaps, Vegas lines
- **Cash Score System**: Composite 0-100 score optimized for cash games
- **Tier Classification**: LOCK/CORE/FRINGE/FADE based on floor value
- **Interactive Lineup Builder**: Lock players, swap within constraints, view explanations
- **Excel Export**: Full merged and scored slate for external analysis

---

## Quickstart

### Prerequisites

- Node.js **v16+**
- npm (or another Node package manager)

### Install & Run

```bash
git clone <repository-url>
cd "DFS Optimizer"
npm install
npm run dev
```

Then open `http://localhost:5173` in your browser.

### Build for Production

```bash
npm run build
npm run preview
```

---

## Basic Usage Flow

1. **Upload core data (required)**
   - **Step 1 – Yahoo**: Export the NFL DFS player pool from Yahoo and upload
   - **Step 2 – PFR**: Download season fantasy stats from Pro Football Reference
   - **Step 3 – FantasyPros**: Upload projections for QB/RB/WR/TE/DST

2. **Add context sources (recommended)**
   - **Weekly data**: Last 4 games fantasy points
   - **Snap counts**: Season and last-3-week snap percentages
   - **Defense rankings**: Points allowed by position
   - **Vegas**: Paste tab-delimited Vegas lines

3. **Generate lineups**
   - Lock players as desired
   - Click "Generate Lineups"
   - Review warnings and explanations

4. **Export to Excel**
   - Click **Download Excel** for the merged, scored slate

---

## Architecture

```
src/
├── config/
│   └── CashGameConfig.js      # Centralized configuration
├── models/
│   ├── CashPlayer.js          # Enhanced player model
│   └── PlayerFactory.js       # Player creation factory
├── scoring/
│   └── CashScoreCalculator.js # V2 scoring with role stability
├── optimizer/
│   ├── ILPOptimizer.js        # ILP-based optimization (HiGHS)
│   ├── OptimizerFactory.js    # Optimizer factory
│   ├── ConstraintValidator.js # Unified validation
│   └── LineupEvaluator.js     # Analysis and sensitivity
├── data/
│   ├── DataEnricher.js        # Role stability enrichment
│   └── ActiveStatusChecker.js # Active status verification
├── utils/
│   ├── LineupOptimizer.js     # Public API (legacy + V2)
│   └── ...                    # Data processing utilities
└── components/
    ├── LineupDisplay.jsx      # Optimizer UI
    └── UIComponents.jsx       # Upload cards, stats
```

---

## V2 Scoring Formula

The scoring formula incorporates role stability:

| Component | Weight | Description |
|-----------|--------|-------------|
| Floor Value | 40% | Floor points per dollar |
| Role Stability | 25% | Snap %, consistency |
| Value | 25% | Projection per dollar |
| Projection Floor | 8% | True 5th percentile |
| Matchup | 2% | Tie-breaker only |

---

## Documentation

- **[ARCHITECTURE.md](ARCHITECTURE.md)** – System architecture and data flow
- **[SCORING_SYSTEM.md](SCORING_SYSTEM.md)** – Scoring philosophy and formulas
- **[OPTIMIZER_GUIDE.md](OPTIMIZER_GUIDE.md)** – Optimization strategies and constraints

---

## Tech Stack

- **React 18** – UI framework
- **Vite** – Dev server and bundler
- **Tailwind CSS** – Styling
- **XLSX** – Excel file parsing
- **HiGHS** – ILP/MIP solver for optimizer

---

## API Usage

### V2 API (Recommended)

```javascript
import { LineupOptimizer } from './utils/LineupOptimizer.js';

// Single optimal lineup
const result = await LineupOptimizer.optimizeV2(
  processedData,
  {},          // constraint overrides
  []           // locked players
);

console.log(result.lineup);      // Array of players
console.log(result.stats);       // Lineup statistics
console.log(result.warnings);    // Fragility warnings
console.log(result.explanation); // Selection reasons
```

### Legacy API (Backwards Compatible)

```javascript
// Still works as before
const lineups = LineupOptimizer.generateLineups(
  processedData, 5, {}, lockedPlayers
);
```

---

## Testing

```bash
npm test
```

Key test files:
- `ILPOptimizer.test.js` – Optimizer correctness
- `CashScoreCalculator.test.js` – Scoring formula
- `LineupValidators.test.js` – Constraint validation

---

## Notes for Contributors

- Use `CashGameConfig.js` as the single source of truth for all constants
- New scoring features should go through `CashScoreCalculator`
- New constraints should be added to both `ILPOptimizer` and `ConstraintValidator`
- UI changes should coordinate between `LineupDisplay.jsx` and the optimizer modules
