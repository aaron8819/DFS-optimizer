# Red Zone Usage Data Collection Prompt

## Overview

This prompt is part of **Step 2: PFR Season Stats** in the DFS optimizer workflow. Red zone usage data is being added to improve floor calculations and TD probability predictions.

**Why Red Zone Data Matters:**
- TDs are high-variance events that significantly impact fantasy scoring
- Red zone usage directly predicts TD opportunity and probability
- Players with high red zone involvement have more consistent/higher floors
- This data is independent of projections and improves our floor/uncertainty heuristics

## Files Expected in Step 2

You will now upload **5 files** in this step:

| File # | Content | Description |
|--------|---------|-------------|
| 1 | Season Stats | Standard PFR season fantasy stats (already collected) |
| 2 | QB Red Zone | Quarterback red zone passing/rushing stats |
| 3 | RB Red Zone | Running back red zone rushing/receiving stats |
| 4 | WR Red Zone | Wide receiver red zone target/reception stats |
| 5 | TE Red Zone | Tight end red zone target/reception stats |

## Data Source

**Source:** FantasyPros Red Zone Reports
- QB: https://www.fantasypros.com/nfl/reports/red-zone/qb.php
- RB: https://www.fantasypros.com/nfl/reports/red-zone/rb.php
- WR: https://www.fantasypros.com/nfl/reports/red-zone/wr.php
- TE: https://www.fantasypros.com/nfl/reports/red-zone/te.php

**Export Format:** CSV download from FantasyPros

---

## Actual Data Structure (Analyzed from Sample Files)

### Common Format Characteristics
- **File Format:** CSV with quoted fields
- **Player Name Format:** `"Player Name (TEAM)"` - team abbreviation in parentheses
- **Percentage Fields:** Formatted with `%` symbol (e.g., "71.4%") - requires parsing
- **Duplicate Column Names:** Files have duplicate column names (YDS, TD, ATT) for rushing vs receiving
- **Empty Rows:** Files end with empty rows that need filtering

### QB Red Zone Data Structure
**File:** `FantasyPros_Fantasy_Football_Red_Zone_Report_QB.csv`

| Column Index | Header | Description | Usage |
|-------------|--------|-------------|-------|
| 0 | Rank | Overall red zone rank | Reference |
| 1 | Player | "Name (TEAM)" format | **Required** - Name matching |
| 2 | COMP | Red zone completions | High |
| 3 | ATT | Red zone pass attempts | High |
| 4 | PCT | Completion percentage | Medium |
| 5 | YDS | Red zone passing yards | Medium |
| 6 | Y/A | Yards per attempt | Low |
| 7 | TD | **Red zone passing TDs** | **Critical** |
| 8 | INT | Red zone interceptions | Medium |
| 9 | SACKS | Sacks in red zone | Low |
| 10 | ATT | Red zone rush attempts | High |
| 11 | YDS | Red zone rushing yards | Medium |
| 12 | TD | **Red zone rushing TDs** | **Critical** |
| 13 | PCT | Rush attempt share | Medium |
| 14 | FL | Fumbles lost | Low |
| 15 | G | Games played | **Required** - per-game calc |
| 16 | FPTS | RZ fantasy points | Reference |
| 17 | FPTS/G | RZ fantasy points/game | Reference |
| 18 | ROST % | Roster percentage | Low |

**Key Metrics for QB:**
- `rz_pass_td` = Column 7 (passing TDs)
- `rz_rush_td` = Column 12 (rushing TDs)
- `rz_total_td` = rz_pass_td + rz_rush_td
- `rz_pass_att` = Column 3
- `rz_rush_att` = Column 10
- `rz_int` = Column 8

### RB Red Zone Data Structure
**File:** `FantasyPros_Fantasy_Football_Red_Zone_Report_RB.csv`

| Column Index | Header | Description | Usage |
|-------------|--------|-------------|-------|
| 0 | Rank | Overall red zone rank | Reference |
| 1 | Player | "Name (TEAM)" format | **Required** |
| 2 | ATT | **Red zone rush attempts** | **Critical** |
| 3 | YDS | Red zone rushing yards | Medium |
| 4 | Y/A | Yards per attempt | Low |
| 5 | TD | **Red zone rushing TDs** | **Critical** |
| 6 | PCT | **Rush attempt share** | **Critical** |
| 7 | REC | Red zone receptions | High |
| 8 | TGT | Red zone targets | High |
| 9 | REC PCT | Reception percentage | Low |
| 10 | YDS | Red zone receiving yards | Medium |
| 11 | Y/R | Yards per reception | Low |
| 12 | TD | **Red zone receiving TDs** | **Critical** |
| 13 | TGT PCT | Target share | High |
| 14 | FL | Fumbles lost | Low |
| 15 | G | Games played | **Required** |
| 16 | FPTS | RZ fantasy points | Reference |
| 17 | FPTS/G | RZ fantasy points/game | Reference |
| 18 | ROST % | Roster percentage | Low |

**Key Metrics for RB:**
- `rz_rush_att` = Column 2
- `rz_rush_td` = Column 5
- `rz_rush_share` = Column 6 (parse %)
- `rz_targets` = Column 8
- `rz_rec_td` = Column 12
- `rz_total_td` = rz_rush_td + rz_rec_td
- `rz_touches` = rz_rush_att + rz_rec (Column 7)

### WR Red Zone Data Structure
**File:** `FantasyPros_Fantasy_Football_Red_Zone_Report_WR.csv`

| Column Index | Header | Description | Usage |
|-------------|--------|-------------|-------|
| 0 | Rank | Overall red zone rank | Reference |
| 1 | Player | "Name (TEAM)" format | **Required** |
| 2 | REC | Red zone receptions | High |
| 3 | TGT | **Red zone targets** | **Critical** |
| 4 | REC PCT | Reception percentage | Medium |
| 5 | YDS | Red zone receiving yards | Medium |
| 6 | Y/R | Yards per reception | Low |
| 7 | TD | **Red zone receiving TDs** | **Critical** |
| 8 | TGT PCT | **Target share** | **Critical** |
| 9 | ATT | Red zone rush attempts | Low (jet sweeps) |
| 10 | YDS | Red zone rushing yards | Low |
| 11 | TD | Red zone rushing TDs | Medium |
| 12 | PCT | Rush attempt share | Low |
| 13 | FL | Fumbles lost | Low |
| 14 | G | Games played | **Required** |
| 15 | FPTS | RZ fantasy points | Reference |
| 16 | FPTS/G | RZ fantasy points/game | Reference |
| 17 | ROST % | Roster percentage | Low |

**Key Metrics for WR:**
- `rz_targets` = Column 3
- `rz_rec` = Column 2
- `rz_rec_td` = Column 7
- `rz_target_share` = Column 8 (parse %)
- `rz_rush_td` = Column 11 (for players like Deebo)
- `rz_total_td` = rz_rec_td + rz_rush_td

### TE Red Zone Data Structure
**File:** `FantasyPros_Fantasy_Football_Red_Zone_Report_TE.csv`

| Column Index | Header | Description | Usage |
|-------------|--------|-------------|-------|
| 0 | Rank | Overall red zone rank | Reference |
| 1 | Player | "Name (TEAM)" format | **Required** |
| 2 | REC | Red zone receptions | High |
| 3 | TGT | **Red zone targets** | **Critical** |
| 4 | REC PCT | Reception percentage | Medium |
| 5 | YDS | Red zone receiving yards | Medium |
| 6 | Y/R | Yards per reception | Low |
| 7 | TD | **Red zone receiving TDs** | **Critical** |
| 8 | TGT PCT | **Target share** | **Critical** |
| 9 | ATT | Red zone rush attempts | Low |
| 10 | YDS | Red zone rushing yards | Low |
| 11 | TD | Red zone rushing TDs | Medium |
| 12 | PCT | Rush attempt share | Low |
| 13 | FL | Fumbles lost | Low |
| 14 | G | Games played | **Required** |
| 15 | FPTS | RZ fantasy points | Reference |
| 16 | FPTS/G | RZ fantasy points/game | Reference |
| 17 | ROST % | Roster percentage | Low |

**Key Metrics for TE:**
- Same structure as WR
- `rz_targets` = Column 3
- `rz_rec_td` = Column 7
- `rz_target_share` = Column 8

---

## Data Processing Requirements

### 1. Player Name Parsing
```javascript
// Extract player name and team from "Player Name (TEAM)" format
function parsePlayerName(rawName) {
  const match = rawName.match(/^(.+?)\s*\(([A-Z]{2,3})\)$/);
  if (match) {
    return { name: match[1].trim(), team: match[2] };
  }
  return { name: rawName, team: null };
}
// Example: "Jauan Jennings (SF)" → { name: "Jauan Jennings", team: "SF" }
```

### 2. Percentage Parsing
```javascript
// Parse percentage strings like "71.4%" to decimal
function parsePercentage(pctString) {
  if (!pctString || pctString === '0%') return 0;
  const value = parseFloat(pctString.replace('%', ''));
  return isNaN(value) ? 0 : value / 100;
}
// Example: "71.4%" → 0.714
```

### 3. Handling Duplicate Column Names
Since CSV headers have duplicate names (YDS, TD, ATT), we must use **column indices** rather than header names:

```javascript
// Parse by position-specific column indices
const QB_COLUMNS = {
  player: 1,
  pass_att: 3,
  pass_td: 7,
  int: 8,
  rush_att: 10,
  rush_td: 12,
  games: 15
};

const RB_COLUMNS = {
  player: 1,
  rush_att: 2,
  rush_td: 5,
  rush_share: 6,
  targets: 8,
  rec_td: 12,
  target_share: 13,
  games: 15
};
// ... similar for WR, TE
```

---

## Key Metrics to Extract

### Per Player (All Positions)
| Metric | Description | Formula |
|--------|-------------|---------|
| `rz_total_td` | Total red zone TDs | Sum of passing/rushing/receiving TDs |
| `rz_td_per_game` | Red zone TDs per game | rz_total_td / games |
| `rz_opportunities` | Total RZ opportunities | Attempts + targets |
| `rz_opp_per_game` | RZ opportunities per game | rz_opportunities / games |

### Position-Specific
| Position | Key Share Metric | Description |
|----------|-----------------|-------------|
| QB | `rz_pass_att` | Red zone pass attempts (volume indicator) |
| RB | `rz_rush_share` | % of team's RZ rush attempts |
| WR | `rz_target_share` | % of team's RZ targets |
| TE | `rz_target_share` | % of team's RZ targets |

---

## How Red Zone Data Will Be Used

### 1. Floor Adjustment (Primary Use)
```javascript
// Red zone usage affects floor consistency (TD probability)
// Players with high RZ share have more TD opportunities = higher floor
function applyRedZoneFloorBoost(player) {
  const { position, rz_target_share, rz_rush_share, rz_td_per_game } = player;
  
  // Get relevant share based on position
  let rzShare = 0;
  if (position === 'RB') {
    rzShare = rz_rush_share || 0;
  } else if (['WR', 'TE'].includes(position)) {
    rzShare = rz_target_share || 0;
  }
  
  // Floor boost: up to +5% for elite RZ usage (>50% share)
  // Scaled: 50%+ share = +5%, 25% share = +2.5%, etc.
  const floorBoost = Math.min(rzShare * 0.10, 0.05);
  
  // Additional boost for proven TD scorers (>0.5 TD/game in RZ)
  const tdBoost = rz_td_per_game > 0.5 ? 0.02 : 0;
  
  return 1 + floorBoost + tdBoost;
}
```

### 2. Role Stability Enhancement
```javascript
// High RZ usage indicates valuable role = more stable
function getRedZoneRoleBonus(player) {
  const { rz_opportunities, games } = player;
  const rzOppPerGame = rz_opportunities / games;
  
  // 3+ RZ opportunities per game = elite usage
  // Bonus: up to +0.05 (5%) to role stability score
  return Math.min(rzOppPerGame / 60, 0.05);
}
```

### 3. Uncertainty Calibration
```javascript
// Players with high RZ usage have LOWER TD variance
// (More chances = more predictable TD output)
function adjustUncertaintyForRedZone(player, baseUncertainty) {
  const { rz_td_per_game, rz_opportunities, games } = player;
  const rzOppPerGame = rz_opportunities / games;
  
  // High RZ usage = reduce uncertainty
  // 3+ RZ opp/game reduces uncertainty by up to 10%
  const reductionFactor = Math.min(rzOppPerGame / 30, 0.10);
  
  return baseUncertainty * (1 - reductionFactor);
}
```

---

## Sample Data Highlights

### Top RZ Players by Position (from sample data)

**QB Red Zone Leaders:**
| Player | Pass TD | Rush TD | Total TD |
|--------|---------|---------|----------|
| Trevor Lawrence | 10 | 2 | 12 |
| Brock Purdy | 8 | 1 | 9 |
| Josh Allen | 7 | 1 | 8 |

**RB Red Zone Leaders:**
| Player | Rush TD | Rec TD | Rush Share |
|--------|---------|--------|------------|
| Chase Brown | 2 | 3 | 52.9% |
| Christian McCaffrey | 2 | 2 | 85.2% |
| Jahmyr Gibbs | 3 | 1 | 61.1% |

**WR Red Zone Leaders:**
| Player | Rec TD | Target Share |
|--------|--------|--------------|
| Jauan Jennings | 4 | 77.8% |
| Isaac TeSlaa | 3 | 31.8% |
| Alec Pierce | 3 | 44.4% |

**TE Red Zone Leaders:**
| Player | Rec TD | Target Share |
|--------|--------|--------------|
| Kyle Pitts Sr. | 4 | 83.3% |
| Brock Bowers | 4 | 100.0% |
| Trey McBride | 3 | 83.3% |

---

## Implementation Plan

### Phase 1: Create RedZoneProcessor.js
New utility file to handle parsing and processing of red zone CSV files.

### Phase 2: Update FileProcessor.js
Modify Step 2 to accept 5 files instead of 1:
- File 1: PFR Season Stats (existing)
- Files 2-5: Red Zone data by position

### Phase 3: Update DataEnricher.js
Add red zone stats to player enrichment:
- Match players by normalized name
- Add `rz_*` fields to player objects

### Phase 4: Update CashScoreCalculator.js
Incorporate red zone metrics:
- Floor adjustment based on RZ share
- Role stability boost for RZ involvement
- Uncertainty reduction for high RZ usage

### Phase 5: Update UI
Display red zone metrics:
- Add RZ TD column to player table
- Show RZ share in player cards
- Visual indicator for RZ specialists

---

## Next Steps

**Ready to implement!** The data structure is now fully analyzed. Proceed with:

1. Creating `RedZoneProcessor.js` with position-specific parsing
2. Updating the file upload flow for Step 2
3. Integrating red zone metrics into scoring calculations

