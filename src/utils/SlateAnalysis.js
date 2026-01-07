/**
 * Slate Analysis - Comprehensive player analysis and ranking for DFS cash games
 * 
 * Provides:
 * - Cash Grade calculation (A+ to C)
 * - Multiple ranking perspectives (Top Plays, Value, Safe, Game Stacks)
 * - Slate overview insights
 * - Smart reason generation
 */
import { CashScoreCalculator } from '../scoring/CashScoreCalculator.js';
import { CASH_GAME_CONFIG, determineTier } from '../config/CashGameConfig';

// Grade thresholds based on normalized cash grade (0-100 scale)
const GRADE_THRESHOLDS = {
  'A+': 85,  // Elite - must-plays
  'A': 70,   // Great - core plays
  'B+': 55,  // Good - solid options
  'B': 40,   // Average - acceptable
  'C': 0     // Below average - risky
};

// Grade display configuration
const GRADE_CONFIG = {
  'A+': { emoji: '🔒', label: 'MUST-PLAY', color: 'emerald', bgClass: 'bg-emerald-500', textClass: 'text-emerald-600', borderClass: 'border-emerald-500' },
  'A': { emoji: '⭐', label: 'CORE PLAY', color: 'green', bgClass: 'bg-green-500', textClass: 'text-green-600', borderClass: 'border-green-500' },
  'B+': { emoji: '👍', label: 'SOLID', color: 'blue', bgClass: 'bg-blue-500', textClass: 'text-blue-600', borderClass: 'border-blue-500' },
  'B': { emoji: '👌', label: 'OKAY', color: 'yellow', bgClass: 'bg-yellow-500', textClass: 'text-yellow-700', borderClass: 'border-yellow-500' },
  'C': { emoji: '⚠️', label: 'RISKY', color: 'red', bgClass: 'bg-red-500', textClass: 'text-red-600', borderClass: 'border-red-500' }
};

const isDefensePosition = (position) => {
  return position === 'DEF' || position === 'DST' || position === 'D/ST';
};

/**
 * Calculate Cash Grade for a player
 * Uses a composite of floor safety, game environment, and matchup
 * 
 * @param {Object} player - Player object with all metrics
 * @param {Object} context - Data context with ranges for normalization
 * @returns {Object} { grade, gradeScore, gradeConfig }
 */
const calculateCashGrade = (player, context) => {
  const projection = player.projected_points || 0;
  const salary = player.salary || 1;
  
  // Calculate value and floor_value if not present
  let value = player.value;
  if (!value && projection > 0 && salary > 0) {
    value = projection / salary;
  }
  value = value || 0;
  
  // Calculate floor value if not present
  let floorValue = player.floor_value;
  if (!floorValue && projection > 0 && salary > 0) {
    const floorMultiplier = CASH_GAME_CONFIG.floor?.multipliers?.[player.position] || 0.65;
    const floorPoints = projection * floorMultiplier;
    floorValue = floorPoints / salary;
  }
  floorValue = floorValue || 0;
  
  const oppRank = parseFloat(player.opp_rank_vs_pos || 16);
  const gameTotal = parseFloat(player.game_total || 44);
  const spread = parseFloat(player.spread || 0);
  
  // Normalize floor value to 0-100 scale
  // Use context ranges if available, otherwise use sensible defaults
  let floorScore = 0;
  const floorValMin = context?.floorValRange?.min ?? 0.05;
  const floorValMax = context?.floorValRange?.max ?? 0.50;
  if (floorValMax > floorValMin) {
    floorScore = ((floorValue - floorValMin) / (floorValMax - floorValMin)) * 100;
  } else if (floorValue > 0) {
    // Fallback: scale based on typical range (0.10 - 0.40 is good for cash)
    floorScore = Math.min(100, (floorValue / 0.35) * 100);
  }
  floorScore = Math.min(100, Math.max(0, floorScore));
  
  // Normalize value to 0-100 scale
  let valueScore = 0;
  const valueMin = context?.valueRange?.min ?? 0.05;
  const valueMax = context?.valueRange?.max ?? 0.80;
  if (valueMax > valueMin) {
    valueScore = ((value - valueMin) / (valueMax - valueMin)) * 100;
  } else if (value > 0) {
    // Fallback: scale based on typical range (0.15 - 0.50 is good value)
    valueScore = Math.min(100, (value / 0.45) * 100);
  }
  valueScore = Math.min(100, Math.max(0, valueScore));
  
  // Game environment score (0-100)
  // Higher game total = better for offense, worse for defense
  let gameEnvScore = ((gameTotal - 38) / (56 - 38)) * 100; // 38-56 range
  gameEnvScore = Math.min(100, Math.max(0, gameEnvScore));
  if (isDefensePosition(player.position)) {
    gameEnvScore = 100 - gameEnvScore; // Inverse for defense
  }
  
  // Matchup score (0-100) - lower rank = better matchup
  let matchupScore = ((32 - oppRank) / 31) * 100;
  matchupScore = Math.min(100, Math.max(0, matchupScore));
  
  // Spread impact (position-specific)
  let spreadScore = 50; // Neutral
  if (!isDefensePosition(player.position)) {
    if (player.position === 'RB') {
      // RBs prefer to be on favorites (negative spread)
      spreadScore = spread < 0 ? 50 + Math.min(50, Math.abs(spread) * 5) : 50 - Math.min(30, spread * 3);
    } else {
      // QB/WR/TE slightly prefer being underdogs (more passing)
      spreadScore = spread > 0 ? 50 + Math.min(30, spread * 3) : 50;
    }
  } else {
    // Defense prefers opponent to be underdog (they'll have to pass more, turnovers)
    spreadScore = spread > 0 ? 50 + Math.min(40, spread * 4) : 50 - Math.min(30, Math.abs(spread) * 3);
  }
  spreadScore = Math.min(100, Math.max(0, spreadScore));
  
  // Composite Cash Grade (weighted)
  // Floor safety: 45% - Primary for cash
  // Value: 25% - Points per dollar
  // Game environment: 15% - Scoring opportunity
  // Matchup: 10% - Defensive strength
  // Spread: 5% - Game script
  const gradeScore = (
    (floorScore * 0.45) +
    (valueScore * 0.25) +
    (gameEnvScore * 0.15) +
    (matchupScore * 0.10) +
    (spreadScore * 0.05)
  );
  
  // Determine letter grade
  let grade = 'C';
  for (const [g, threshold] of Object.entries(GRADE_THRESHOLDS)) {
    if (gradeScore >= threshold) {
      grade = g;
      break;
    }
  }
  
  return {
    grade,
    gradeScore,
    gradeConfig: GRADE_CONFIG[grade],
    components: {
      floorScore,
      valueScore,
      gameEnvScore,
      matchupScore,
      spreadScore
    }
  };
};

/**
 * Generate smart, specific reasons for a player
 * @param {Object} player - Player object
 * @param {Object} gradeData - Grade calculation data
 * @returns {Array} Array of reason strings (max 2)
 */
const generateSmartReasons = (player, gradeData) => {
  const reasons = [];
  const { components } = gradeData;
  const position = player.position;
  
  // Priority 1: Floor safety
  if (components.floorScore >= 80) {
    reasons.push('Elite floor protection');
  } else if (components.floorScore >= 60) {
    reasons.push('High floor');
  }
  
  // Priority 2: Game environment
  if (!isDefensePosition(position)) {
    const gameTotal = parseFloat(player.game_total || 0);
    if (gameTotal >= 50) {
      reasons.push(`High O/U (${gameTotal.toFixed(0)})`);
    } else if (gameTotal >= 46 && reasons.length < 2) {
      reasons.push(`Good game total`);
    }
  } else {
    const gameTotal = parseFloat(player.game_total || 50);
    if (gameTotal <= 40) {
      reasons.push('Low-scoring game');
    }
  }
  
  // Priority 3: Matchup
  const oppRank = parseFloat(player.opp_rank_vs_pos || 16);
  if (oppRank <= 8 && reasons.length < 2) {
    reasons.push(`Smash matchup (#${Math.round(oppRank)})`);
  } else if (oppRank <= 12 && reasons.length < 2) {
    reasons.push(`Great matchup (#${Math.round(oppRank)})`);
  }
  
  // Priority 4: Value/Salary
  if (components.valueScore >= 75 && reasons.length < 2) {
    reasons.push('Elite value');
  } else if (components.valueScore >= 60 && reasons.length < 2) {
    reasons.push('Strong value');
  }
  
  // Priority 5: Game script
  const spread = parseFloat(player.spread || 0);
  if (position === 'RB' && spread <= -6 && reasons.length < 2) {
    reasons.push('Heavy favorite (run game)');
  } else if ((position === 'WR' || position === 'QB') && spread >= 4 && reasons.length < 2) {
    reasons.push('Pass-heavy script');
  }
  
  // Default reasons if none found
  if (reasons.length === 0) {
    if (player.projected_points >= 15 && position === 'QB') {
      reasons.push('High projection');
    } else if (player.projected_points >= 12 && position !== 'QB') {
      reasons.push('Solid projection');
    } else {
      reasons.push('Viable cash option');
    }
  }
  
  return reasons.slice(0, 2);
};

/**
 * Analyze a player and return comprehensive analysis data
 */
const analyzePlayer = (player, context) => {
  const gradeData = calculateCashGrade(player, context);
  const reasons = generateSmartReasons(player, gradeData);
  
  // Calculate floor points
  const floorPoints = CashScoreCalculator.calculateFloor(player);
  
  return {
    // Core info
    name: player.player_name,
    team: player.team,
    opponent: player.opponent,
    position: player.position,
    salary: player.salary,
    projected: player.projected_points || 0,
    
    // Scores
    floorPoints,
    floorValue: player.floor_value || 0,
    value: player.value || 0,
    cashScore: player.cash_score || 0,
    
    // Grade
    grade: gradeData.grade,
    gradeScore: gradeData.gradeScore,
    gradeConfig: gradeData.gradeConfig,
    
    // Context
    oppRank: player.opp_rank_vs_pos,
    gameTotal: player.game_total,
    teamTotal: player.team_total,
    spread: player.spread,
    
    // Insights
    reasons,
    tier: player.cash_tier || determineTier(player.floor_value || 0)
  };
};

/**
 * Get slate overview with insights
 */
export const getSlateOverview = (processedData) => {
  if (!processedData || processedData.length === 0) {
    return null;
  }
  
  const dataContext = CashScoreCalculator.calculateDataContext(processedData);
  
  console.log('=== SLATE ANALYSIS DEBUG ===');
  console.log('Data context:', dataContext);
  console.log('Total players:', processedData.length);
  
  // Analyze all valid players
  const validPlayers = processedData.filter(p => 
    p.salary > 0 && 
    p.projected_points > 4.5 && 
    p.position
  );
  
  console.log('Valid players (salary > 0, proj > 4.5):', validPlayers.length);
  
  // Log sample player data
  if (validPlayers.length > 0) {
    const sample = validPlayers[0];
    console.log('Sample player:', {
      name: sample.player_name,
      position: sample.position,
      salary: sample.salary,
      projected: sample.projected_points,
      floor_value: sample.floor_value,
      value: sample.value,
      game_total: sample.game_total,
      team_total: sample.team_total,
      spread: sample.spread,
      opp_rank: sample.opp_rank_vs_pos
    });
    
    // Check how many players have game_total
    const withGameTotal = validPlayers.filter(p => p.game_total && parseFloat(p.game_total) > 0).length;
    console.log(`Players with game_total: ${withGameTotal}/${validPlayers.length}`);
  }
  
  const analyzedPlayers = validPlayers.map(p => analyzePlayer(p, dataContext));
  
  // Log grade distribution
  const gradeCounts = { 'A+': 0, 'A': 0, 'B+': 0, 'B': 0, 'C': 0 };
  analyzedPlayers.forEach(p => {
    gradeCounts[p.grade] = (gradeCounts[p.grade] || 0) + 1;
  });
  console.log('Grade distribution:', gradeCounts);
  
  // Get top 3 games by O/U
  const gameMap = new Map();
  validPlayers.forEach(player => {
    if (!player.team || !player.opponent || !player.game_total) return;
    const gameTotal = parseFloat(player.game_total);
    if (isNaN(gameTotal) || gameTotal <= 0) return;
    
    const teams = [player.team.trim(), player.opponent.trim()].sort();
    const gameKey = teams.join('@');
    
    if (!gameMap.has(gameKey)) {
      gameMap.set(gameKey, {
        team1: player.team.trim(),
        team2: player.opponent.trim(),
        gameTotal,
        spread: player.spread ? parseFloat(player.spread) : null,
        team1Total: player.team_total ? parseFloat(player.team_total) : null
      });
    }
  });
  
  const topGames = Array.from(gameMap.values())
    .sort((a, b) => b.gameTotal - a.gameTotal)
    .slice(0, 3);
  
  // Get best matchups by position (lowest opp_rank)
  const bestMatchups = {};
  ['QB', 'RB', 'WR', 'TE'].forEach(pos => {
    const posPlayers = analyzedPlayers
      .filter(p => p.position === pos && p.oppRank)
      .sort((a, b) => a.oppRank - b.oppRank);
    
    if (posPlayers.length > 0) {
      const weakestDef = posPlayers[0];
      bestMatchups[pos] = {
        team: weakestDef.opponent,
        rank: weakestDef.oppRank
      };
    }
  });
  
  // Get "Today's Locks" - A+ players across all positions
  const todaysLocks = analyzedPlayers
    .filter(p => p.grade === 'A+')
    .sort((a, b) => b.gradeScore - a.gradeScore)
    .slice(0, 3);
  
  // Find the best value tier (position with most A/A+ grade players relative to pool)
  const positionGrades = {};
  ['QB', 'RB', 'WR', 'TE', 'DST'].forEach(pos => {
    const posPlayers = analyzedPlayers.filter(p => 
      pos === 'DST' ? isDefensePosition(p.position) : p.position === pos
    );
    if (posPlayers.length > 0) {
      const elitePct = posPlayers.filter(p => p.grade === 'A+' || p.grade === 'A').length / posPlayers.length;
      positionGrades[pos] = { elitePct, count: posPlayers.length };
    }
  });
  
  const valueTier = Object.entries(positionGrades)
    .filter(([_, data]) => data.count >= 3)
    .sort((a, b) => b[1].elitePct - a[1].elitePct)
    .slice(0, 2)
    .map(([pos, data]) => ({ position: pos, elitePct: data.elitePct }));
  
  return {
    topGames,
    bestMatchups,
    todaysLocks,
    valueTier,
    playerCount: validPlayers.length
  };
};

/**
 * Get players organized by view type
 */
export const getPlayersByView = (processedData, viewType = 'topPlays') => {
  if (!processedData || processedData.length === 0) {
    return { byPosition: {}, allPlayers: [] };
  }
  
  const dataContext = CashScoreCalculator.calculateDataContext(processedData);
  
  // Analyze all valid players
  const validPlayers = processedData.filter(p => 
    p.salary > 0 && 
    p.projected_points > 4.5 && 
    p.position &&
    !p.is_injured
  );
  
  const analyzedPlayers = validPlayers.map(p => analyzePlayer(p, dataContext));
  
  // Sort based on view type
  let sortFn;
  switch (viewType) {
    case 'value':
      sortFn = (a, b) => (b.value || 0) - (a.value || 0);
      break;
    case 'safe':
      sortFn = (a, b) => (b.floorValue || 0) - (a.floorValue || 0);
      break;
    case 'gameStacks':
      // Sort by game total, then by grade
      sortFn = (a, b) => {
        const aGame = parseFloat(a.gameTotal || 0);
        const bGame = parseFloat(b.gameTotal || 0);
        if (Math.abs(aGame - bGame) > 2) return bGame - aGame;
        return b.gradeScore - a.gradeScore;
      };
      break;
    case 'topPlays':
    default:
      // Primary: Grade, Secondary: Grade Score
      sortFn = (a, b) => {
        const gradeOrder = { 'A+': 5, 'A': 4, 'B+': 3, 'B': 2, 'C': 1 };
        const gradeDiff = (gradeOrder[b.grade] || 0) - (gradeOrder[a.grade] || 0);
        if (gradeDiff !== 0) return gradeDiff;
        return b.gradeScore - a.gradeScore;
      };
      break;
  }
  
  // Group by position
  const byPosition = {
    QB: [],
    RB: [],
    WR: [],
    TE: [],
    DST: []
  };
  
  analyzedPlayers.forEach(player => {
    const pos = isDefensePosition(player.position) ? 'DST' : player.position;
    if (byPosition[pos]) {
      byPosition[pos].push(player);
    }
  });
  
  // Sort each position and limit to top 5
  Object.keys(byPosition).forEach(pos => {
    byPosition[pos] = byPosition[pos]
      .sort(sortFn)
      .slice(0, 5)
      .map((p, idx) => ({ ...p, rank: idx + 1 }));
  });
  
  // Get all sorted players for cross-position views
  const allPlayers = analyzedPlayers.sort(sortFn);
  
  return { byPosition, allPlayers };
};

/**
 * Get players grouped by game for Game Stacks view
 */
export const getPlayersByGame = (processedData) => {
  if (!processedData || processedData.length === 0) {
    return [];
  }
  
  const dataContext = CashScoreCalculator.calculateDataContext(processedData);
  
  // Analyze all valid players
  const validPlayers = processedData.filter(p => 
    p.salary > 0 && 
    p.projected_points > 4.5 && 
    p.position &&
    !p.is_injured
  );
  
  const analyzedPlayers = validPlayers.map(p => analyzePlayer(p, dataContext));
  
  // Group by game
  const gameMap = new Map();
  
  analyzedPlayers.forEach(player => {
    if (!player.team || !player.opponent) return;
    
    const teams = [player.team.trim(), player.opponent.trim()].sort();
    const gameKey = teams.join(' vs ');
    
    if (!gameMap.has(gameKey)) {
      gameMap.set(gameKey, {
        gameKey,
        team1: teams[0],
        team2: teams[1],
        gameTotal: parseFloat(player.gameTotal || 44),
        players: []
      });
    }
    
    gameMap.get(gameKey).players.push(player);
  });
  
  // Sort games by total, sort players within each game by grade
  return Array.from(gameMap.values())
    .sort((a, b) => b.gameTotal - a.gameTotal)
    .map(game => ({
      ...game,
      players: game.players
        .sort((a, b) => b.gradeScore - a.gradeScore)
        .slice(0, 8) // Top 8 per game
    }));
};

export const SlateAnalysis = {
  getSlateOverview,
  getPlayersByView,
  getPlayersByGame,
  calculateCashGrade,
  analyzePlayer,
  GRADE_CONFIG,
  GRADE_THRESHOLDS
};

export default SlateAnalysis;

