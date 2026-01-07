# Data Collection and Scoring System Analysis Prompt

## Objective

Analyze the raw data collection and scoring system of this DFS optimizer workflow to determine:
1. **Data Utilization**: Is all collected raw data being used optimally to determine scoring?
2. **Data Gaps**: Is there additional data or presentation of data that would make this DFS optimizer more robust?

## System Overview

This is a Yahoo NFL DFS cash-game optimizer that:
- Merges data from multiple sources (Yahoo, Pro Football Reference, FantasyPros, weekly stats, snap counts, defense rankings, Vegas lines)
- Calculates cash-game scores using a weighted formula (40% floor value, 25% role stability, 25% value, 8% projection floor, 2% matchup)
- Generates optimized lineups using ILP (Integer Linear Programming)
- Focuses on cash games (50/50, Double-Up, H2H) which prioritize floor and consistency over upside

## Data Collection Sources

### 1. Yahoo Data (Required)
**Source**: Yahoo DFS player pool export
**Fields Collected**:
- Player name (First Name, Last Name)
- Position
- Team
- Opponent
- Salary
- Injury Status
- Game information (home/away)

**Usage in Scoring**:
- Salary: Used to calculate value metrics (projection/salary, floor/salary)
- Position: Used for position-specific floor multipliers and uncertainty estimates
- Injury Status: Used to filter out injured players
- Opponent: Used for matchup ranking (2% weight in cash score)

**Potential Gaps**:
- No Yahoo projection used (only FantasyPros projections are used)
- Injury status is binary (injured/not injured) - no severity or probability
- No game time/weather information

### 2. Pro Football Reference (PFR) Data (Required)
**Source**: Season fantasy stats export
**Fields Collected**:
- Games played, games started
- Age
- Passing stats: completions, attempts, yards, TDs, INTs
- Rushing stats: attempts, yards, YPA, TDs
- Receiving stats: targets, receptions, yards, YPR, TDs
- Fumbles, fumbles lost
- Total TDs, two-point conversions
- Fantasy points (standard, PPR)
- VBD (Value Based Drafting)
- Position rank

**Usage in Scoring**:
- Games played: Used for per-game calculations (touches/game, targets/game, fantasy points/game)
- Rush attempts, receptions: Used to calculate touch share
- Targets: Used to calculate target share
- Season fantasy points: Used for historical context (fant_ppg)
- Position rank: Stored but not directly used in scoring

**Potential Gaps**:
- Only season totals - no recent trend analysis (last 4 games handled separately)
- No red zone usage data
- No route participation data
- No air yards/target depth data
- No broken tackle/elusiveness metrics
- No offensive line metrics for RBs
- No target quality (target depth, contested catch rate) for WRs/TEs

### 3. FantasyPros Projections (Required)
**Source**: Position-specific projection files (QB, RB, WR, TE, DST)
**Fields Collected**:
- Player name
- Projected fantasy points

**Usage in Scoring**:
- **PRIMARY PROJECTION SOURCE**: This is the ONLY projection used (Yahoo projections ignored)
- Used to calculate:
  - Value (projection/salary)
  - Floor points (projection × position multiplier)
  - Floor value (floor/salary)
  - Projection uncertainty estimates (low, high, floor)

**Potential Gaps**:
- Only point projection - no range or confidence interval
- No position-specific projection breakdowns (e.g., passing yards, TDs for QB)
- No ownership projections
- No alternative projection sources for comparison/validation
- No projection accuracy tracking over time

### 4. Weekly Data (Optional)
**Source**: Single file with weekly fantasy points (columns 1-17 for weeks)
**Fields Collected**:
- Weekly fantasy points for each week
- Last 4 games: average, minimum (floor), standard deviation
- Games played count

**Usage in Scoring**:
- Last 4 min: Blended with projection-based floor (30% weight)
- Last 4 avg: Used as proxy for recent form
- Last 4 stdev: Used for volatility calculations
- Used to calculate role volatility (coefficient of variation)

**Potential Gaps**:
- Only last 4 weeks - no longer-term trends
- No opponent-adjusted scoring
- No home/away splits
- No game script context (winning/losing, blowouts)
- No injury/rest context for low scores

### 5. Snap Count Data (Optional)
**Source**: File with weekly snap percentages
**Fields Collected**:
- Season average snap percentage
- Last 3 weeks average snap percentage
- Weekly snap percentages (weeks 1-18)

**Usage in Scoring**:
- Season snap %: Used in role stability calculation (40% weight)
- Last 3 snap %: Used in role stability calculation (60% weight)
- Snap stability score: Calculated from variance in snap percentages
- Role stability score: 25% weight in cash score

**Potential Gaps**:
- Only snap percentage - no snap count by formation/role
- No red zone snap percentage
- No target share within snaps (e.g., WR with 80% snaps but 5% target share)
- No route participation data
- No snap trends by game script

### 6. Defense Rankings (Optional)
**Source**: Excel file with defense rankings by position
**Fields Collected**:
- Team name
- Rankings vs QB, RB, WR, TE, DST (1-32, lower is better)

**Usage in Scoring**:
- Opponent rank vs position: 2% weight in cash score (tie-breaker only)
- Normalized to 0-1 scale: (32 - rank) / 31

**Potential Gaps**:
- Only overall rankings - no position-specific breakdowns (e.g., vs WR1, WR2, slot WR)
- No recent form (last 4 weeks vs season)
- No home/away splits
- No pace of play data
- No red zone defense rankings
- No pass rush pressure rates
- No coverage scheme data (man vs zone)

### 7. Vegas Lines (Optional)
**Source**: Tab-delimited paste (Team, Implied Total, Spread, Game Total)
**Fields Collected**:
- Team implied total
- Spread
- Game total (over/under)

**Usage in Scoring**:
- Currently stored but **NOT USED IN SCORING**
- Mentioned in config as potential "game total boost" but not implemented
- Could be used for game script prediction

**Potential Gaps**:
- **CRITICAL**: Data collected but not utilized in scoring
- No individual player props (passing yards, rushing yards, receiving yards)
- No team total trends
- No weather information
- No pace implications

## Scoring System Analysis

### Current Scoring Formula
```
Cash Score = (40% × Floor Value) + 
             (25% × Role Stability) + 
             (25% × Value) + 
             (8% × Projection Floor) + 
             (2% × Matchup)
```

### Data Utilization in Scoring Components

#### 1. Floor Value (40% weight)
**Calculation**: `floor_points / salary`

**Data Used**:
- Projection (from FantasyPros)
- Position (for floor multiplier: QB 0.70, RB 0.65, WR 0.60, TE 0.55, DEF 0.50)
- Last 4 min (blended 30% if available)
- Salary (from Yahoo)

**Potential Improvements**:
- Use opponent-adjusted floor (account for tough matchups)
- Use game script-adjusted floor (positive game script for RBs, negative for passing)
- Use red zone usage to adjust floor (more red zone touches = higher floor)
- Use target quality (depth, catch rate) for WR/TE floor

#### 2. Role Stability (25% weight)
**Calculation**: `snap_stability_score × volatility_adjustment`

**Data Used**:
- Season snap % (40% weight)
- Last 3 snap % (60% weight)
- Weekly snap variance (if available)
- Last 4 games variance (coefficient of variation)

**Potential Improvements**:
- Red zone snap % (more predictive of TDs)
- Target share within snaps (usage quality)
- Route participation % (for WRs/TEs)
- Formation-specific usage (3WR sets, 2RB sets)
- Recent trend direction (increasing vs decreasing usage)

#### 3. Value (25% weight)
**Calculation**: `projected_points / salary`

**Data Used**:
- Projection (from FantasyPros)
- Salary (from Yahoo)

**Potential Improvements**:
- Ownership-adjusted value (lower ownership = higher value in cash)
- Opponent-adjusted projection (not just ranking, but actual points allowed)
- Game script-adjusted projection (positive for RBs in favorites, negative in underdogs)
- Vegas props integration (if player props exceed projection, indicates value)

#### 4. Projection Floor (8% weight)
**Calculation**: `statistical_floor (5th percentile) blended with historical_min`

**Data Used**:
- Projection (from FantasyPros)
- Position-specific uncertainty (QB 25%, RB 35%, WR 40%, TE 35%, DEF 45%)
- Last 4 min (60% weight in blend)

**Potential Improvements**:
- Opponent-adjusted uncertainty (tough matchups = higher variance)
- Role stability-adjusted uncertainty (volatile roles = higher variance)
- Historical projection accuracy (some sources more accurate than others)
- Injury risk-adjusted uncertainty

#### 5. Matchup (2% weight)
**Calculation**: `(32 - opp_rank) / 31`

**Data Used**:
- Opponent rank vs position (from defense rankings)

**Potential Improvements**:
- Position-specific matchup (WR1 vs CB1, slot WR vs slot CB)
- Recent form (last 4 weeks vs season)
- Home/away splits
- Pace of play (faster pace = more opportunities)
- Coverage scheme (man vs zone for WRs)

## Underutilized Data

### Currently Collected But Not Used

1. **Vegas Lines** (CRITICAL GAP)
   - Team implied totals: Could predict game script
   - Spread: Could predict positive/negative game script
   - Game total: Could boost players in high-scoring games
   - **Recommendation**: Implement game script adjustments for RBs (favorites) and passing (underdogs)

2. **PFR Season Stats**
   - Position rank: Not used
   - VBD: Not used
   - Per-game rates: Calculated but not used in scoring
   - Age: Collected but not used

3. **Weekly Data Granularity**
   - Individual week scores: Only aggregated (last 4 avg/min/stdev)
   - Could identify trends, streaks, recent form changes

4. **Snap Count Granularity**
   - Weekly snap percentages: Only used for variance calculation
   - Could identify recent trends (increasing/decreasing usage)

### Data Quality Issues

1. **Placeholder Values**
   - When snap data unavailable: defaults to 0.5 (neutral)
   - When weekly data unavailable: uses projection-based estimates only
   - **Impact**: Players with missing data get neutral scores, may be incorrectly ranked

2. **Name Matching**
   - Normalization may miss players (middle initials, suffixes)
   - **Impact**: Some players may not get PFR/snap data matched

3. **Projection Source**
   - Only FantasyPros used (no validation against other sources)
   - **Impact**: If FantasyPros is inaccurate for a player, entire scoring is off

## Missing Data That Would Improve Robustness

### High Priority

1. **Red Zone Usage**
   - Red zone targets (WR/TE)
   - Red zone carries (RB)
   - Red zone snap percentage
   - **Impact**: TDs are high-variance; red zone usage predicts TD probability

2. **Target Quality Metrics**
   - Average target depth (air yards)
   - Contested catch rate
   - Target separation
   - **Impact**: Better predicts reception probability and yardage

3. **Game Script Data**
   - Team implied total (from Vegas - already collected but not used)
   - Spread (from Vegas - already collected but not used)
   - Pace of play (plays per game)
   - **Impact**: Predicts volume and opportunity

4. **Route Participation**
   - Routes run per game
   - Route participation percentage
   - **Impact**: Better role stability metric than snap % alone

5. **Ownership Projections**
   - Expected ownership percentage
   - **Impact**: In cash games, lower ownership = higher value (less correlation with field)

### Medium Priority

6. **Opponent-Specific Matchups**
   - CB1 vs WR1 rankings
   - Slot CB vs slot WR rankings
   - Run defense vs RB rankings (by RB type: power, receiving)
   - **Impact**: More accurate matchup scoring

7. **Weather Data**
   - Wind speed (affects passing)
   - Precipitation (affects passing and kicking)
   - Temperature (affects game pace)
   - **Impact**: Adjusts projections for weather-sensitive positions

8. **Injury Context**
   - Injury severity (probable, questionable, doubtful)
   - Practice participation (full, limited, DNP)
   - **Impact**: Better injury risk assessment

9. **Recent Form Trends**
   - Last 4 weeks vs season average (trending up/down)
   - Opponent-adjusted recent form
   - **Impact**: Identifies players with changing roles

10. **Team Context**
    - Offensive line rankings (for RBs)
    - Target competition (for WRs/TEs)
    - Backfield competition (for RBs)
    - **Impact**: Better role stability assessment

### Low Priority (Nice to Have)

11. **Advanced Metrics**
    - Broken tackle rate (RB)
    - Yards after contact (RB)
    - Yards after catch (WR/TE)
    - Pass rush pressure rate (vs QB)
    - **Impact**: Fine-tuning projections

12. **Historical Projection Accuracy**
    - Track FantasyPros accuracy by position
    - Track accuracy by player type
    - **Impact**: Adjust uncertainty estimates based on source reliability

13. **Alternative Projections**
    - Multiple projection sources (Yahoo, ESPN, etc.)
    - Consensus projections
    - **Impact**: Validation and uncertainty reduction

## Data Presentation Recommendations

### Current State
- Data is merged and enriched
- Excel export available with all fields
- UI shows key metrics (cash score, tier, floor value)

### Recommended Enhancements

1. **Data Quality Indicators**
   - Show which data sources matched (PFR ✓, Snap ✓, Weekly ✓)
   - Highlight players with missing critical data
   - Show confidence scores based on data completeness

2. **Trend Visualization**
   - Last 4 weeks scoring trend (graph)
   - Snap % trend (graph)
   - Usage trend (increasing/decreasing)

3. **Contextual Information**
   - Game script prediction (favorite/underdog, high/low total)
   - Weather impact (if available)
   - Injury risk level
   - Ownership projection (if available)

4. **Comparative Analysis**
   - Show player vs position average
   - Show player vs salary tier average
   - Show player vs opponent average allowed

5. **Sensitivity Analysis**
   - Show how cash score changes with projection ±10%
   - Show floor value at different projection levels
   - Show break-even analysis

## Specific Analysis Questions

1. **Vegas Data Utilization**: Why is Vegas data (team totals, spreads) collected but not used in scoring? Should game script adjustments be implemented?

2. **Projection Source**: Is using only FantasyPros optimal? Should multiple sources be averaged or weighted?

3. **Role Stability Calculation**: Is snap % variance the best metric? Should target share within snaps be weighted more heavily?

4. **Floor Calculation**: Should floor be opponent-adjusted? A RB with 15-point projection vs top-5 run defense should have lower floor than vs bottom-5.

5. **Matchup Weight**: Is 2% weight appropriate? Should it be higher for certain positions (e.g., WRs more matchup-dependent than RBs)?

6. **Missing Data Handling**: Are placeholder values (0.5 for snap stability) appropriate? Should players with missing data be flagged or excluded?

7. **Recent Form**: Should recent form (last 4 weeks) be weighted more heavily than season averages for role stability?

8. **Red Zone Data**: How critical is red zone usage data? Should it be a required field or can it be estimated?

9. **Ownership**: Should ownership projections be incorporated? In cash games, lower ownership can be valuable.

10. **Data Validation**: Should the system validate projections against historical performance? Flag outliers?

## Expected Output

Provide a comprehensive analysis that:
1. **Maps all collected data** to scoring components
2. **Identifies underutilized data** (collected but not used optimally)
3. **Identifies missing data** that would improve robustness
4. **Recommends specific improvements** with priority rankings
5. **Suggests data presentation enhancements** for better decision-making
6. **Answers the specific analysis questions** above

Focus on actionable recommendations that would meaningfully improve the optimizer's performance in cash games.



