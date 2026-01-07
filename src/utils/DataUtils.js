// ==================== UTILITIES ====================

export const DataUtils = {
  normalizePlayerName: (name) => {
    if (!name) return '';
    
    // Remove team abbreviations in parentheses like (NYG), (SF), etc.
    let normalized = name.replace(/\s*\([A-Z]{2,4}\)\s*/g, '');
    
    // Convert to lowercase
    normalized = normalized.toLowerCase();
    
    // Remove suffixes (Jr., Sr., II, III, IV, V, etc.)
    normalized = normalized.replace(/\s+(jr\.?|sr\.?|ii|iii|iv|v|vi|vii|viii)$/i, '');
    
    // Handle initials with periods (e.g., "A.J." -> "aj")
    // Replace patterns like "a.j." or "a. j." with "aj"
    normalized = normalized.replace(/([a-z])\.\s*([a-z])\./g, '$1$2');
    normalized = normalized.replace(/([a-z])\.\s*([a-z])/g, '$1$2');
    
    // Replace hyphens with spaces (keep apostrophes for now)
    normalized = normalized.replace(/-/g, ' ');
    
    // Handle apostrophes - replace with space (e.g., "O'Connell" -> "o connell")
    normalized = normalized.replace(/'/g, ' ');
    
    // Remove periods (standalone periods)
    normalized = normalized.replace(/\./g, ' ');
    
    // Remove all non-alphabetic characters except spaces
    normalized = normalized.replace(/[^a-z\s]/g, '');
    
    // Normalize multiple spaces to single space and trim
    normalized = normalized.replace(/\s+/g, ' ').trim();
    
    // Remove single character middle initials (e.g., "john a smith" -> "john smith")
    // But keep if it's the only name part or if it's part of a combined initial (like "aj")
    const parts = normalized.split(' ');
    if (parts.length > 2) {
      // Filter out single character parts (middle initials), but keep combined initials like "aj"
      normalized = parts.filter(part => part.length > 1 || part.length === 0).join(' ');
    }
    
    // Final cleanup - remove any remaining single spaces or empty parts
    normalized = normalized.replace(/\s+/g, ' ').trim();
    
    return normalized;
  },

  normalizeTeamName: (team) => {
    const teamMap = {
      'arizona cardinals': 'ARI', 'cardinals': 'ARI', 'ari': 'ARI',
      'atlanta falcons': 'ATL', 'falcons': 'ATL', 'atl': 'ATL',
      'baltimore ravens': 'BAL', 'ravens': 'BAL', 'bal': 'BAL',
      'buffalo bills': 'BUF', 'bills': 'BUF', 'buf': 'BUF',
      'carolina panthers': 'CAR', 'panthers': 'CAR', 'car': 'CAR',
      'chicago bears': 'CHI', 'bears': 'CHI', 'chi': 'CHI',
      'cincinnati bengals': 'CIN', 'bengals': 'CIN', 'cin': 'CIN',
      'cleveland browns': 'CLE', 'browns': 'CLE', 'cle': 'CLE',
      'dallas cowboys': 'DAL', 'cowboys': 'DAL', 'dal': 'DAL',
      'denver broncos': 'DEN', 'broncos': 'DEN', 'den': 'DEN',
      'detroit lions': 'DET', 'lions': 'DET', 'det': 'DET',
      'green bay packers': 'GB', 'packers': 'GB', 'gb': 'GB', 'gnb': 'GB',
      'houston texans': 'HOU', 'texans': 'HOU', 'hou': 'HOU',
      'indianapolis colts': 'IND', 'colts': 'IND', 'ind': 'IND',
      'jacksonville jaguars': 'JAX', 'jaguars': 'JAX', 'jax': 'JAX', 'jac': 'JAX',
      'kansas city chiefs': 'KC', 'chiefs': 'KC', 'kc': 'KC', 'kan': 'KC',
      'las vegas raiders': 'LV', 'raiders': 'LV', 'lv': 'LV', 'lvr': 'LV',
      'los angeles chargers': 'LAC', 'chargers': 'LAC', 'lac': 'LAC',
      'los angeles rams': 'LAR', 'rams': 'LAR', 'lar': 'LAR', 'la': 'LAR',
      'miami dolphins': 'MIA', 'dolphins': 'MIA', 'mia': 'MIA',
      'minnesota vikings': 'MIN', 'vikings': 'MIN', 'min': 'MIN',
      'new england patriots': 'NE', 'patriots': 'NE', 'ne': 'NE',
      'new orleans saints': 'NO', 'saints': 'NO', 'no': 'NO', 'nor': 'NO',
      'new york giants': 'NYG', 'giants': 'NYG', 'nyg': 'NYG',
      'new york jets': 'NYJ', 'jets': 'NYJ', 'nyj': 'NYJ',
      'philadelphia eagles': 'PHI', 'eagles': 'PHI', 'phi': 'PHI',
      'pittsburgh steelers': 'PIT', 'steelers': 'PIT', 'pit': 'PIT',
      'san francisco 49ers': 'SF', '49ers': 'SF', 'sf': 'SF', 'sfo': 'SF',
      'seattle seahawks': 'SEA', 'seahawks': 'SEA', 'sea': 'SEA',
      'tampa bay buccaneers': 'TB', 'buccaneers': 'TB', 'tb': 'TB',
      'tennessee titans': 'TEN', 'titans': 'TEN', 'ten': 'TEN',
      'washington commanders': 'WAS', 'commanders': 'WAS', 'was': 'WAS'
    };
    const normalized = team.toLowerCase().trim();
    return teamMap[normalized] || team;
  }
};

