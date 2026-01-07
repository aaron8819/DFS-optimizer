import * as XLSX from 'xlsx';
import { Logger } from './Logger';
import { RedZoneProcessor } from './RedZoneProcessor';

export const FileProcessor = {
  readExcelFile: (file, options = {}) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const workbook = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
          const sheet = workbook.Sheets[workbook.SheetNames[0]];
          
          // For PFR files, we need to find the correct header row
          if (options.isPFR) {
            const data = FileProcessor.parsePFRSheet(sheet);
            resolve(data);
          } else {
            const data = XLSX.utils.sheet_to_json(sheet);
            resolve(data);
          }
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
  },

  parsePFRSheet: (sheet) => {
    // Convert sheet to array of arrays to find header row
    const range = XLSX.utils.decode_range(sheet['!ref']);
    const rows = [];
    
    // Read all rows as arrays
    for (let R = range.s.r; R <= range.e.r; ++R) {
      const row = [];
      for (let C = range.s.c; C <= range.e.c; ++C) {
        const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
        const cell = sheet[cellAddress];
        row.push(cell ? cell.v : '');
      }
      rows.push(row);
    }
    
    // Find the header row - look for row containing "Player", "Tm", "FantPos"
    let headerRowIndex = -1;
    const headerKeywords = ['Player', 'Tm', 'FantPos', 'Age', 'Games'];
    
    for (let i = 0; i < Math.min(20, rows.length); i++) {
      const rowText = rows[i].join(' ').toLowerCase();
      const matches = headerKeywords.filter(keyword => rowText.includes(keyword.toLowerCase()));
      if (matches.length >= 3) {
        headerRowIndex = i;
        break;
      }
    }
    
    if (headerRowIndex === -1) {
      Logger.warn('Could not find PFR header row, trying default parsing');
      return XLSX.utils.sheet_to_json(sheet, { defval: '' });
    }
    
    // Extract headers from the found row
    const headers = rows[headerRowIndex].map((h, idx) => {
      const header = String(h || '').trim();
      // If header is empty, use column letter as fallback
      return header || `__EMPTY_${idx}`;
    });
    
    Logger.debug('Found PFR header row at index', headerRowIndex);
    Logger.debug('PFR Headers:', headers.slice(0, 10));
    
    // Parse data rows (skip header row and any rows before it)
    const data = [];
    for (let i = headerRowIndex + 1; i < rows.length; i++) {
      const row = rows[i];
      // Skip empty rows
      if (row.every(cell => !cell || String(cell).trim() === '')) continue;
      
      const rowObj = {};
      headers.forEach((header, idx) => {
        if (header && !header.startsWith('__EMPTY')) {
          rowObj[header] = row[idx] || '';
        }
      });
      
      // Only add rows that have a Player name
      if (rowObj.Player && String(rowObj.Player).trim()) {
        data.push(rowObj);
      }
    }
    
    Logger.info(`Parsed ${data.length} PFR data rows`);
    return data;
  },

  detectPositionFromData: (data) => {
    if (data.length === 0) return null;
    
    // Try multiple column name variations
    const positionColumns = ['POS', 'Pos', 'Position', 'FantPos', 'FANT_POS', 'FANT POS', 'Pos.', 'POSITION'];
    
    for (const col of positionColumns) {
      const firstPos = data[0][col];
      if (firstPos) {
        const posStr = String(firstPos).toUpperCase();
        if (posStr.includes('QB')) return 'QB';
        if (posStr.includes('RB')) return 'RB';
        if (posStr.includes('WR')) return 'WR';
        if (posStr.includes('TE')) return 'TE';
        if (posStr.includes('DST') || posStr.includes('DEF') || posStr.includes('D/ST')) return 'DST';
      }
    }
    
    // Try to detect from multiple rows if first row doesn't have position
    for (let i = 0; i < Math.min(5, data.length); i++) {
      for (const col of positionColumns) {
        const pos = data[i][col];
        if (pos) {
          const posStr = String(pos).toUpperCase();
          if (posStr.includes('QB')) return 'QB';
          if (posStr.includes('RB')) return 'RB';
          if (posStr.includes('WR')) return 'WR';
          if (posStr.includes('TE')) return 'TE';
          if (posStr.includes('DST') || posStr.includes('DEF') || posStr.includes('D/ST')) return 'DST';
        }
      }
    }
    
    return null;
  },

  detectPositionFromFilename: (filename) => {
    const lower = filename.toLowerCase();
    
    // More flexible patterns for position detection
    // Check for DST first (most specific)
    if (lower.includes('dst') || lower.includes('def') || lower.includes('d/st') || lower.includes('defense')) {
      return 'DST';
    }
    
    // Check for QB patterns
    if (lower.includes('qb') || lower.includes('quarterback')) {
      return 'QB';
    }
    
    // Check for RB patterns
    if (lower.includes('rb') || lower.includes('running') || lower.includes('rushing')) {
      return 'RB';
    }
    
    // Check for WR patterns
    if (lower.includes('wr') || lower.includes('wide') || lower.includes('receiver')) {
      return 'WR';
    }
    
    // Check for TE patterns
    if (lower.includes('te') || lower.includes('tight')) {
      return 'TE';
    }
    
    return null;
  },

  /**
   * Check if a file is a red zone data file (CSV from FantasyPros)
   * @param {string} filename - File name
   * @returns {boolean} True if this is a red zone file
   */
  isRedZoneFile: (filename) => {
    if (!filename) return false;
    const lower = filename.toLowerCase();
    return (lower.includes('red_zone') || lower.includes('redzone') || lower.includes('red-zone')) &&
           lower.endsWith('.csv');
  },

  /**
   * Detect position from red zone filename
   * @param {string} filename - File name
   * @returns {string|null} Position (QB, RB, WR, TE) or null
   */
  detectRedZonePosition: (filename) => {
    return RedZoneProcessor.detectPositionFromFilename(filename);
  },

  /**
   * Read a red zone CSV file and parse by position
   * @param {File} file - CSV file
   * @returns {Promise<{position: string, data: Object}>} Position and parsed data map
   */
  readRedZoneFile: async (file) => {
    const position = FileProcessor.detectRedZonePosition(file.name);
    if (!position) {
      throw new Error(`Could not detect position from filename: ${file.name}`);
    }

    const rows = await RedZoneProcessor.readCSVFile(file);
    const data = RedZoneProcessor.parseByPosition(rows, position);
    
    return { position, data };
  },

  /**
   * Process multiple red zone files and return combined map
   * @param {FileList|Array} files - Array of red zone CSV files
   * @returns {Promise<Object>} Combined red zone data map
   */
  processRedZoneFiles: async (files) => {
    const fileArray = Array.from(files);
    const redZoneFiles = fileArray.filter(f => FileProcessor.isRedZoneFile(f.name));
    
    if (redZoneFiles.length === 0) {
      Logger.warn('No red zone files detected');
      return {};
    }

    const filesToProcess = redZoneFiles.map(file => ({
      file,
      position: FileProcessor.detectRedZonePosition(file.name)
    }));

    return await RedZoneProcessor.processRedZoneFiles(filesToProcess);
  }
};

