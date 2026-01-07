import { FileProcessor } from '../FileProcessor';

describe('FileProcessor', () => {
  describe('detectPositionFromData', () => {
    test('detects QB position', () => {
      const data = [{ POS: 'QB', Player: 'Test QB' }];
      const position = FileProcessor.detectPositionFromData(data);
      expect(position).toBe('QB');
    });

    test('detects RB position', () => {
      const data = [{ Position: 'RB', Player: 'Test RB' }];
      const position = FileProcessor.detectPositionFromData(data);
      expect(position).toBe('RB');
    });

    test('detects WR position', () => {
      const data = [{ FantPos: 'WR', Player: 'Test WR' }];
      const position = FileProcessor.detectPositionFromData(data);
      expect(position).toBe('WR');
    });

    test('detects TE position', () => {
      const data = [{ Pos: 'TE', Player: 'Test TE' }];
      const position = FileProcessor.detectPositionFromData(data);
      expect(position).toBe('TE');
    });

    test('detects DST position', () => {
      const data = [{ POS: 'DST', Player: 'Test DST' }];
      const position = FileProcessor.detectPositionFromData(data);
      expect(position).toBe('DST');
    });

    test('returns null for empty data', () => {
      const position = FileProcessor.detectPositionFromData([]);
      expect(position).toBeNull();
    });

    test('returns null when position not found', () => {
      const data = [{ Player: 'Test Player' }];
      const position = FileProcessor.detectPositionFromData(data);
      expect(position).toBeNull();
    });

    test('checks multiple rows if first row has no position', () => {
      const data = [
        { Player: 'Player 1' },
        { Player: 'Player 2', POS: 'RB' }
      ];
      const position = FileProcessor.detectPositionFromData(data);
      expect(position).toBe('RB');
    });
  });

  describe('detectPositionFromFilename', () => {
    test('detects QB from filename', () => {
      const position = FileProcessor.detectPositionFromFilename('qb-projections.xlsx');
      expect(position).toBe('QB');
    });

    test('detects RB from filename', () => {
      const position = FileProcessor.detectPositionFromFilename('running-back-stats.csv');
      expect(position).toBe('RB');
    });

    test('detects WR from filename', () => {
      const position = FileProcessor.detectPositionFromFilename('wide-receiver-data.xlsx');
      expect(position).toBe('WR');
    });

    test('detects TE from filename', () => {
      const position = FileProcessor.detectPositionFromFilename('tight-end-projections.xlsx');
      expect(position).toBe('TE');
    });

    test('detects DST from filename', () => {
      const position = FileProcessor.detectPositionFromFilename('defense-rankings.xlsx');
      expect(position).toBe('DST');
    });

    test('returns null when position not found in filename', () => {
      const position = FileProcessor.detectPositionFromFilename('random-file.xlsx');
      expect(position).toBeNull();
    });

    test('handles case insensitive filenames', () => {
      const position = FileProcessor.detectPositionFromFilename('QB_DATA.XLSX');
      expect(position).toBe('QB');
    });
  });
});

