/**
 * RedZoneProcessor - Parse and process FantasyPros Red Zone data
 * 
 * Handles position-specific red zone CSV files (QB, RB, WR, TE) and extracts
 * key metrics for floor adjustments and role stability calculations.
 * 
 * Data Source: FantasyPros Red Zone Reports
 * - https://www.fantasypros.com/nfl/reports/red-zone/qb.php
 * - https://www.fantasypros.com/nfl/reports/red-zone/rb.php
 * - https://www.fantasypros.com/nfl/reports/red-zone/wr.php
 * - https://www.fantasypros.com/nfl/reports/red-zone/te.php
 */

import { DataUtils } from './DataUtils';
import { Logger } from './Logger';

// Column indices for each position (due to duplicate column names in CSVs)
const COLUMN_INDICES = {
  QB: {
    player: 1,
    pass_comp: 2,
    pass_att: 3,
    pass_pct: 4,
    pass_yds: 5,
    pass_ypa: 6,
    pass_td: 7,
    int: 8,
    sacks: 9,
    rush_att: 10,
    rush_yds: 11,
    rush_td: 12,
    rush_pct: 13,
    fumbles: 14,
    games: 15,
    fpts: 16,
    fpts_g: 17,
    rost_pct: 18
  },
  RB: {
    player: 1,
    rush_att: 2,
    rush_yds: 3,
    rush_ypa: 4,
    rush_td: 5,
    rush_pct: 6,  // Rush attempt share
    rec: 7,
    targets: 8,
    rec_pct: 9,
    rec_yds: 10,
    rec_ypr: 11,
    rec_td: 12,
    target_pct: 13,  // Target share
    fumbles: 14,
    games: 15,
    fpts: 16,
    fpts_g: 17,
    rost_pct: 18
  },
  WR: {
    player: 1,
    rec: 2,
    targets: 3,
    rec_pct: 4,
    rec_yds: 5,
    rec_ypr: 6,
    rec_td: 7,
    target_pct: 8,  // Target share
    rush_att: 9,
    rush_yds: 10,
    rush_td: 11,
    rush_pct: 12,
    fumbles: 13,
    games: 14,
    fpts: 15,
    fpts_g: 16,
    rost_pct: 17
  },
  TE: {
    player: 1,
    rec: 2,
    targets: 3,
    rec_pct: 4,
    rec_yds: 5,
    rec_ypr: 6,
    rec_td: 7,
    target_pct: 8,  // Target share
    rush_att: 9,
    rush_yds: 10,
    rush_td: 11,
    rush_pct: 12,
    fumbles: 13,
    games: 14,
    fpts: 15,
    fpts_g: 16,
    rost_pct: 17
  }
};

export const RedZoneProcessor = {
  /**
   * Parse player name from FantasyPros format: "Player Name (TEAM)"
   * @param {string} rawName - Raw player name string
   * @returns {Object} { name: string, team: string }
   */
  parsePlayerName: (rawName) => {
    if (!rawName || typeof rawName !== 'string') {
      return { name: '', team: null };
    }
    
    // Remove quotes if present
    const cleaned = rawName.replace(/^"|"$/g, '').trim();
    
    // Match pattern: "Player Name (TEAM)" or "Player Name Jr. (TEAM)"
    const match = cleaned.match(/^(.+?)\s*\(([A-Z]{2,3})\)$/);
    if (match) {
      return { 
        name: match[1].trim(), 
        team: match[2] 
      };
    }
    
    return { name: cleaned, team: null };
  },

  /**
   * Parse percentage string to decimal (0-1)
   * @param {string} pctString - Percentage string like "71.4%" or "0%"
   * @returns {number} Decimal value (0-1)
   */
  parsePercentage: (pctString) => {
    if (!pctString || pctString === '0%' || pctString === '0.0%') return 0;
    if (typeof pctString === 'number') return pctString > 1 ? pctString / 100 : pctString;
    
    const value = parseFloat(String(pctString).replace('%', ''));
    return isNaN(value) ? 0 : value / 100;
  },

  /**
   * Parse integer value
   * @param {any} value - Value to parse
   * @returns {number} Parsed integer or 0
   */
  parseInt: (value) => {
    if (value === null || value === undefined || value === '') return 0;
    const parsed = parseInt(value, 10);
    return isNaN(parsed) ? 0 : parsed;
  },

  /**
   * Parse float value
   * @param {any} value - Value to parse
   * @returns {number} Parsed float or 0
   */
  parseFloat: (value) => {
    if (value === null || value === undefined || value === '') return 0;
    const parsed = parseFloat(value);
    return isNaN(parsed) ? 0 : parsed;
  },

  /**
   * Detect position from filename
   * @param {string} filename - File name
   * @returns {string|null} Position (QB, RB, WR, TE) or null
   */
  detectPositionFromFilename: (filename) => {
    if (!filename) return null;
    const lower = filename.toLowerCase();
    
    // Check for red zone report pattern
    if (lower.includes('red_zone') || lower.includes('redzone') || lower.includes('red-zone')) {
      if (lower.includes('qb')) return 'QB';
      if (lower.includes('rb')) return 'RB';
      if (lower.includes('wr')) return 'WR';
      if (lower.includes('te')) return 'TE';
    }
    
    return null;
  },

  /**
   * Parse QB red zone data
   * @param {Array} rows - Array of row arrays (parsed CSV)
   * @returns {Object} Map of normalized player names to red zone stats
   */
  parseQBRedZone: (rows) => {
    const idx = COLUMN_INDICES.QB;
    const redZoneMap = {};
    
    // Skip header row (index 0)
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length === 0) continue;
      
      const { name, team } = RedZoneProcessor.parsePlayerName(row[idx.player]);
      if (!name) continue;
      
      const normalizedName = DataUtils.normalizePlayerName(name);
      if (!normalizedName) continue;
      
      const passTD = RedZoneProcessor.parseInt(row[idx.pass_td]);
      const rushTD = RedZoneProcessor.parseInt(row[idx.rush_td]);
      const games = RedZoneProcessor.parseInt(row[idx.games]) || 1;
      
      redZoneMap[normalizedName] = {
        position: 'QB',
        team,
        rz_pass_att: RedZoneProcessor.parseInt(row[idx.pass_att]),
        rz_pass_comp: RedZoneProcessor.parseInt(row[idx.pass_comp]),
        rz_pass_td: passTD,
        rz_int: RedZoneProcessor.parseInt(row[idx.int]),
        rz_rush_att: RedZoneProcessor.parseInt(row[idx.rush_att]),
        rz_rush_td: rushTD,
        rz_total_td: passTD + rushTD,
        rz_games: games,
        rz_td_per_game: (passTD + rushTD) / games,
        rz_fpts: RedZoneProcessor.parseFloat(row[idx.fpts]),
        rz_fpts_g: RedZoneProcessor.parseFloat(row[idx.fpts_g])
      };
    }
    
    Logger.info(`✓ QB Red Zone: Parsed ${Object.keys(redZoneMap).length} players`);
    return redZoneMap;
  },

  /**
   * Parse RB red zone data
   * @param {Array} rows - Array of row arrays (parsed CSV)
   * @returns {Object} Map of normalized player names to red zone stats
   */
  parseRBRedZone: (rows) => {
    const idx = COLUMN_INDICES.RB;
    const redZoneMap = {};
    
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length === 0) continue;
      
      const { name, team } = RedZoneProcessor.parsePlayerName(row[idx.player]);
      if (!name) continue;
      
      const normalizedName = DataUtils.normalizePlayerName(name);
      if (!normalizedName) continue;
      
      const rushTD = RedZoneProcessor.parseInt(row[idx.rush_td]);
      const recTD = RedZoneProcessor.parseInt(row[idx.rec_td]);
      const rushAtt = RedZoneProcessor.parseInt(row[idx.rush_att]);
      const rec = RedZoneProcessor.parseInt(row[idx.rec]);
      const games = RedZoneProcessor.parseInt(row[idx.games]) || 1;
      
      redZoneMap[normalizedName] = {
        position: 'RB',
        team,
        rz_rush_att: rushAtt,
        rz_rush_td: rushTD,
        rz_rush_share: RedZoneProcessor.parsePercentage(row[idx.rush_pct]),
        rz_targets: RedZoneProcessor.parseInt(row[idx.targets]),
        rz_rec: rec,
        rz_rec_td: recTD,
        rz_target_share: RedZoneProcessor.parsePercentage(row[idx.target_pct]),
        rz_total_td: rushTD + recTD,
        rz_touches: rushAtt + rec,
        rz_games: games,
        rz_td_per_game: (rushTD + recTD) / games,
        rz_touches_per_game: (rushAtt + rec) / games,
        rz_fpts: RedZoneProcessor.parseFloat(row[idx.fpts]),
        rz_fpts_g: RedZoneProcessor.parseFloat(row[idx.fpts_g])
      };
    }
    
    Logger.info(`✓ RB Red Zone: Parsed ${Object.keys(redZoneMap).length} players`);
    return redZoneMap;
  },

  /**
   * Parse WR red zone data
   * @param {Array} rows - Array of row arrays (parsed CSV)
   * @returns {Object} Map of normalized player names to red zone stats
   */
  parseWRRedZone: (rows) => {
    const idx = COLUMN_INDICES.WR;
    const redZoneMap = {};
    
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length === 0) continue;
      
      const { name, team } = RedZoneProcessor.parsePlayerName(row[idx.player]);
      if (!name) continue;
      
      const normalizedName = DataUtils.normalizePlayerName(name);
      if (!normalizedName) continue;
      
      const recTD = RedZoneProcessor.parseInt(row[idx.rec_td]);
      const rushTD = RedZoneProcessor.parseInt(row[idx.rush_td]);
      const targets = RedZoneProcessor.parseInt(row[idx.targets]);
      const games = RedZoneProcessor.parseInt(row[idx.games]) || 1;
      
      redZoneMap[normalizedName] = {
        position: 'WR',
        team,
        rz_targets: targets,
        rz_rec: RedZoneProcessor.parseInt(row[idx.rec]),
        rz_rec_td: recTD,
        rz_target_share: RedZoneProcessor.parsePercentage(row[idx.target_pct]),
        rz_rush_att: RedZoneProcessor.parseInt(row[idx.rush_att]),
        rz_rush_td: rushTD,
        rz_total_td: recTD + rushTD,
        rz_games: games,
        rz_td_per_game: (recTD + rushTD) / games,
        rz_opportunities: targets + RedZoneProcessor.parseInt(row[idx.rush_att]),
        rz_opp_per_game: (targets + RedZoneProcessor.parseInt(row[idx.rush_att])) / games,
        rz_fpts: RedZoneProcessor.parseFloat(row[idx.fpts]),
        rz_fpts_g: RedZoneProcessor.parseFloat(row[idx.fpts_g])
      };
    }
    
    Logger.info(`✓ WR Red Zone: Parsed ${Object.keys(redZoneMap).length} players`);
    return redZoneMap;
  },

  /**
   * Parse TE red zone data (same structure as WR)
   * @param {Array} rows - Array of row arrays (parsed CSV)
   * @returns {Object} Map of normalized player names to red zone stats
   */
  parseTERedZone: (rows) => {
    const idx = COLUMN_INDICES.TE;
    const redZoneMap = {};
    
    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || row.length === 0) continue;
      
      const { name, team } = RedZoneProcessor.parsePlayerName(row[idx.player]);
      if (!name) continue;
      
      const normalizedName = DataUtils.normalizePlayerName(name);
      if (!normalizedName) continue;
      
      const recTD = RedZoneProcessor.parseInt(row[idx.rec_td]);
      const rushTD = RedZoneProcessor.parseInt(row[idx.rush_td]);
      const targets = RedZoneProcessor.parseInt(row[idx.targets]);
      const games = RedZoneProcessor.parseInt(row[idx.games]) || 1;
      
      redZoneMap[normalizedName] = {
        position: 'TE',
        team,
        rz_targets: targets,
        rz_rec: RedZoneProcessor.parseInt(row[idx.rec]),
        rz_rec_td: recTD,
        rz_target_share: RedZoneProcessor.parsePercentage(row[idx.target_pct]),
        rz_rush_att: RedZoneProcessor.parseInt(row[idx.rush_att]),
        rz_rush_td: rushTD,
        rz_total_td: recTD + rushTD,
        rz_games: games,
        rz_td_per_game: (recTD + rushTD) / games,
        rz_opportunities: targets + RedZoneProcessor.parseInt(row[idx.rush_att]),
        rz_opp_per_game: (targets + RedZoneProcessor.parseInt(row[idx.rush_att])) / games,
        rz_fpts: RedZoneProcessor.parseFloat(row[idx.fpts]),
        rz_fpts_g: RedZoneProcessor.parseFloat(row[idx.fpts_g])
      };
    }
    
    Logger.info(`✓ TE Red Zone: Parsed ${Object.keys(redZoneMap).length} players`);
    return redZoneMap;
  },

  /**
   * Parse red zone CSV data by position
   * @param {Array} rows - Array of row arrays (parsed CSV data)
   * @param {string} position - Position (QB, RB, WR, TE)
   * @returns {Object} Map of normalized player names to red zone stats
   */
  parseByPosition: (rows, position) => {
    if (!rows || rows.length === 0) {
      Logger.warn(`Red Zone: No data for ${position}`);
      return {};
    }
    
    switch (position) {
      case 'QB':
        return RedZoneProcessor.parseQBRedZone(rows);
      case 'RB':
        return RedZoneProcessor.parseRBRedZone(rows);
      case 'WR':
        return RedZoneProcessor.parseWRRedZone(rows);
      case 'TE':
        return RedZoneProcessor.parseTERedZone(rows);
      default:
        Logger.warn(`Red Zone: Unknown position ${position}`);
        return {};
    }
  },

  /**
   * Merge all position-specific red zone maps into a single map
   * @param {Object} qbMap - QB red zone data
   * @param {Object} rbMap - RB red zone data
   * @param {Object} wrMap - WR red zone data
   * @param {Object} teMap - TE red zone data
   * @returns {Object} Combined red zone map
   */
  mergeRedZoneMaps: (qbMap = {}, rbMap = {}, wrMap = {}, teMap = {}) => {
    const combined = {
      ...qbMap,
      ...rbMap,
      ...wrMap,
      ...teMap
    };
    
    Logger.info(`✓ Red Zone Combined: ${Object.keys(combined).length} total players`);
    return combined;
  },

  /**
   * Read CSV file and convert to array of row arrays
   * @param {File} file - CSV file
   * @returns {Promise<Array>} Array of row arrays
   */
  readCSVFile: (file) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      
      reader.onload = (e) => {
        try {
          const text = e.target.result;
          const rows = RedZoneProcessor.parseCSVText(text);
          resolve(rows);
        } catch (err) {
          reject(err);
        }
      };
      
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file);
    });
  },

  /**
   * Parse CSV text into array of row arrays
   * Handles quoted fields and commas within quotes
   * @param {string} text - CSV text content
   * @returns {Array} Array of row arrays
   */
  parseCSVText: (text) => {
    const rows = [];
    const lines = text.split('\n');
    
    for (const line of lines) {
      if (!line.trim()) continue;
      
      // Parse CSV line, handling quoted fields
      const row = [];
      let current = '';
      let inQuotes = false;
      
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          row.push(current.trim().replace(/^"|"$/g, ''));
          current = '';
        } else {
          current += char;
        }
      }
      
      // Push last field
      row.push(current.trim().replace(/^"|"$/g, ''));
      rows.push(row);
    }
    
    return rows;
  },

  /**
   * Process multiple red zone files and return combined map
   * @param {Array<{file: File, position: string}>} files - Array of file/position pairs
   * @returns {Promise<Object>} Combined red zone map
   */
  processRedZoneFiles: async (files) => {
    const maps = { QB: {}, RB: {}, WR: {}, TE: {} };
    
    for (const { file, position } of files) {
      if (!position || !['QB', 'RB', 'WR', 'TE'].includes(position)) {
        Logger.warn(`Red Zone: Skipping file ${file.name} - unknown position`);
        continue;
      }
      
      try {
        const rows = await RedZoneProcessor.readCSVFile(file);
        maps[position] = RedZoneProcessor.parseByPosition(rows, position);
      } catch (err) {
        Logger.error(`Red Zone: Error processing ${file.name}:`, err.message);
      }
    }
    
    return RedZoneProcessor.mergeRedZoneMaps(maps.QB, maps.RB, maps.WR, maps.TE);
  }
};

export default RedZoneProcessor;



