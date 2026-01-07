import { CASH_GAME_CONFIG } from '../config/CashGameConfig.js';

/**
 * Evaluates lineup quality, calculates stats, and explains player selections
 */
export class LineupEvaluator {
  constructor(lineup, allPlayers) {
    this.lineup = lineup;
    this.allPlayers = allPlayers;
  }

  /**
   * Calculate lineup statistics
   */
  getStats() {
    const totalSalary = this.lineup.reduce((sum, p) => sum + (p.salary || 0), 0);
    const totalProjection = this.lineup.reduce((sum, p) => sum + (p.projected_points || p.projection || 0), 0);
    const totalFloor = this.lineup.reduce((sum, p) => {
      const proj = p.projected_points || p.projection || 0;
      const floorMult = CASH_GAME_CONFIG.floor.multipliers[p.position] || 0.6;
      return sum + (p.floor_points || proj * floorMult);
    }, 0);
    const avgCashScore = this.lineup.reduce((sum, p) => sum + (p.cash_score || 0), 0) / this.lineup.length;

    return {
      totalSalary,
      salaryRemaining: 200 - totalSalary,
      totalProjection,
      totalProjected: totalProjection, // Alias
      totalFloor,
      avgCashScore
    };
  }

  /**
   * Calculate fragility score - how dependent is lineup on specific players
   */
  getFragilityScore() {
    const stats = this.getStats();
    
    // Calculate what % of projection comes from top 2 players
    const sorted = [...this.lineup].sort((a, b) => 
      (b.projected_points || b.projection || 0) - (a.projected_points || a.projection || 0)
    );
    
    const top2Projection = sorted.slice(0, 2).reduce((sum, p) => 
      sum + (p.projected_points || p.projection || 0), 0
    );
    const top2Percentage = (top2Projection / stats.totalProjection) * 100;

    // Count players in each tier
    const tierCounts = { LOCK: 0, CORE: 0, FRINGE: 0, FADE: 0 };
    this.lineup.forEach(p => {
      const tier = p.cash_tier || 'FRINGE';
      if (tierCounts[tier] !== undefined) tierCounts[tier]++;
    });

    // Calculate fragility score (lower is better)
    let score = 0;
    
    // Penalize if too much projection from top 2
    if (top2Percentage > 45) score += 20;
    if (top2Percentage > 50) score += 20;
    
    // Penalize FADE tier players
    score += tierCounts.FADE * 15;
    
    // Penalize FRINGE tier players (less)
    score += tierCounts.FRINGE * 5;
    
    // Bonus for LOCK players
    score -= tierCounts.LOCK * 5;

    // Rating based on score
    let rating;
    if (score <= 10) rating = 'Excellent';
    else if (score <= 25) rating = 'Good';
    else if (score <= 40) rating = 'Fair';
    else rating = 'Risky';

    return {
      score,
      rating,
      top2Percentage: top2Percentage.toFixed(1),
      tierBreakdown: tierCounts
    };
  }

  /**
   * Explain why each player was selected
   */
  explainSelections() {
    return this.lineup.map(player => {
      const reasons = [];
      const position = player.position;
      const cashScore = player.cash_score || 0;
      const tier = player.cash_tier || 'FRINGE';
      const projection = player.projected_points || player.projection || 0;
      const floorMult = CASH_GAME_CONFIG.floor.multipliers[position] || 0.6;
      const floorPoints = player.floor_points || projection * floorMult;

      // Tier-based reasons
      if (tier === 'LOCK') {
        reasons.push('Elite cash play (LOCK tier)');
      } else if (tier === 'CORE') {
        reasons.push('Strong cash option (CORE tier)');
      }

      // Floor-based reasons
      const floorRatio = projection > 0 ? (floorPoints / projection) : 0;
      if (floorRatio >= 0.7) {
        reasons.push('High floor player');
      }

      // Matchup reasons
      const oppRank = player.opp_rank_vs_pos ? parseFloat(player.opp_rank_vs_pos) : null;
      if (oppRank !== null && oppRank <= 10) {
        reasons.push('Favorable matchup');
      }

      // Value reasons
      const value = player.value || (projection / (player.salary || 1));
      if (value >= 1.3) {
        reasons.push('Strong value play');
      }

      // Find alternatives at same position
      const alternatives = this._findAlternatives(player);

      // Calculate projection difference vs next best
      const projectionDiffVsNext = alternatives.length > 0 
        ? projection - (alternatives[0].projected_points || alternatives[0].projection || 0)
        : null;

      // Calculate cash score percentile
      const positionPlayers = this.allPlayers.filter(p => p.position === position);
      const betterCount = positionPlayers.filter(p => (p.cash_score || 0) > cashScore).length;
      const cashScorePercentile = positionPlayers.length > 0 
        ? Math.round((betterCount / positionPlayers.length) * 100)
        : null;

      return {
        player: player.player_name || player.playerName,
        position,
        salary: player.salary,
        projection,
        floorPoints,
        cashScore,
        tier,
        reasons,
        projectionDiffVsNext,
        cashScorePercentile,
        alternatives: alternatives.slice(0, 3).map(alt => ({
          name: alt.player_name || alt.playerName,
          salary: alt.salary,
          projection: alt.projected_points || alt.projection || 0,
          floorPoints: this._getPlayerFloorPoints(alt)
        }))
      };
    });
  }

  /**
   * Find alternative players for a position
   */
  _findAlternatives(player) {
    const position = player.position;
    
    // Position-specific minimum projection thresholds for viable alternatives
    const minProjectionByPosition = {
      QB: 15,
      RB: 8,
      WR: 7,
      TE: 6,
      DEF: 4,
      DST: 4,
      'D/ST': 4
    };
    const minProjection = minProjectionByPosition[position] || 5;
    
    return this.allPlayers
      .filter(p => {
        // Same position
        if (p.position !== position) return false;
        // Not the same player
        if ((p.player_name || p.playerName) === (player.player_name || player.playerName)) return false;
        // Not already in lineup
        if (this.lineup.some(lp => 
          (lp.player_name || lp.playerName) === (p.player_name || p.playerName)
        )) return false;
        // Exclude FADE tier players - they're not viable alternatives
        const tier = p.cash_tier || p.cashTier;
        if (tier === 'FADE') return false;
        // Has viable projection for the position
        if ((p.projected_points || p.projection || 0) < minProjection) return false;
        return true;
      })
      .sort((a, b) => (b.cash_score || 0) - (a.cash_score || 0))
      .slice(0, 5);
  }

  /**
   * Calculate floor points for a player
   */
  _getPlayerFloorPoints(player) {
    const proj = player.projected_points || player.projection || 0;
    const floorMult = CASH_GAME_CONFIG.floor.multipliers[player.position] || 0.6;
    return player.floor_points || proj * floorMult;
  }
}
