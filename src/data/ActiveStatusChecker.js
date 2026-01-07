/**
 * ActiveStatusChecker - Verify Player Active Status
 * 
 * Checks if players are still active (not OUT/IR/Inactive).
 * 
 * NOTE: This is a stub implementation. In production, this would:
 * 1. Call an external API (e.g., ESPN, Yahoo, Sleeper) for latest injury reports
 * 2. Cache results with appropriate TTL
 * 3. Handle rate limiting and API errors
 * 
 * Current implementation relies on the is_injured flag from data merge.
 */

export class ActiveStatusChecker {
  /**
   * Check if players are still active
   * @param {Array} players - Array of player objects
   * @returns {Promise<Array>} Players with updated active status
   */
  static async checkActiveStatus(players) {
    if (!players || players.length === 0) {
      return [];
    }

    const now = new Date().toISOString();

    return players.map(player => ({
      ...player,
      isActive: !player.is_injured,
      statusCheckedAt: now,
      injuryStatus: player.injury_status || null
    }));
  }

  /**
   * Flag players whose status may be stale
   * @param {Array} players - Array of player objects
   * @param {number} maxAgeMinutes - Maximum age before considered stale
   * @returns {Array} Players with potentially stale status
   */
  static flagStaleStatus(players, maxAgeMinutes = 60) {
    if (!players || players.length === 0) {
      return [];
    }

    const now = new Date();

    return players.filter(player => {
      if (!player.statusCheckedAt) return true;
      
      const checkedAt = new Date(player.statusCheckedAt);
      const ageMinutes = (now - checkedAt) / 60000;
      
      return ageMinutes > maxAgeMinutes;
    });
  }

  /**
   * Filter out inactive players
   * @param {Array} players - Array of player objects
   * @returns {Array} Active players only
   */
  static filterActive(players) {
    if (!players || players.length === 0) {
      return [];
    }

    return players.filter(player => {
      const isActive = player.isActive !== undefined ? player.isActive : !player.is_injured;
      return isActive;
    });
  }

  /**
   * Get players with concerning injury status
   * @param {Array} players - Array of player objects
   * @returns {Array} Players with injury concerns
   */
  static getInjuryConcerns(players) {
    if (!players || players.length === 0) {
      return [];
    }

    const concerningStatuses = ['QUESTIONABLE', 'DOUBTFUL', 'Q', 'D', 'GTD'];

    return players.filter(player => {
      const status = (player.injury_status || player.injuryStatus || '').toUpperCase();
      return concerningStatuses.some(s => status.includes(s));
    });
  }

  /**
   * Categorize players by injury status
   * @param {Array} players - Array of player objects
   * @returns {Object} Players categorized by status
   */
  static categorizeByStatus(players) {
    if (!players || players.length === 0) {
      return {
        healthy: [],
        questionable: [],
        doubtful: [],
        out: [],
        unknown: []
      };
    }

    const categories = {
      healthy: [],
      questionable: [],
      doubtful: [],
      out: [],
      unknown: []
    };

    players.forEach(player => {
      const status = (player.injury_status || player.injuryStatus || '').toUpperCase();
      const isInjured = player.is_injured || player.isActive === false;

      if (status.includes('OUT') || status.includes('IR') || status === 'O') {
        categories.out.push(player);
      } else if (status.includes('DOUBTFUL') || status === 'D') {
        categories.doubtful.push(player);
      } else if (status.includes('QUESTIONABLE') || status === 'Q' || status.includes('GTD')) {
        categories.questionable.push(player);
      } else if (!status && !isInjured) {
        categories.healthy.push(player);
      } else {
        categories.unknown.push(player);
      }
    });

    return categories;
  }

  /**
   * Generate injury report summary
   * @param {Array} lineup - Lineup players
   * @returns {Object} Injury report for lineup
   */
  static getLineupInjuryReport(lineup) {
    if (!lineup || lineup.length === 0) {
      return { healthy: 0, concerns: [], riskLevel: 'LOW' };
    }

    const categories = ActiveStatusChecker.categorizeByStatus(lineup);
    const concerns = [];

    categories.questionable.forEach(p => {
      concerns.push({
        player: p.player_name || p.playerName,
        status: 'Questionable',
        position: p.position
      });
    });

    categories.doubtful.forEach(p => {
      concerns.push({
        player: p.player_name || p.playerName,
        status: 'Doubtful',
        position: p.position
      });
    });

    categories.out.forEach(p => {
      concerns.push({
        player: p.player_name || p.playerName,
        status: 'Out',
        position: p.position
      });
    });

    // Determine risk level
    let riskLevel = 'LOW';
    if (concerns.length >= 3 || categories.out.length > 0) {
      riskLevel = 'HIGH';
    } else if (concerns.length >= 1 || categories.doubtful.length > 0) {
      riskLevel = 'MEDIUM';
    }

    return {
      healthy: categories.healthy.length,
      concerns,
      riskLevel,
      summary: {
        healthy: categories.healthy.length,
        questionable: categories.questionable.length,
        doubtful: categories.doubtful.length,
        out: categories.out.length
      }
    };
  }
}

export default ActiveStatusChecker;





