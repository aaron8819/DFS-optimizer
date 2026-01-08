import React, { useState } from 'react';
import * as XLSX from 'xlsx';
import { FileProcessor } from './utils/FileProcessor';
import { DataMerger } from './utils/DataMerger';
import { DataProcessors } from './utils/DataProcessors';
import { ExcelExporter } from './utils/ExcelExporter';
import { UploadCard, VegasCard, DownloadCard, VegasPasteArea, StatsCard } from './components/UIComponents';
import { LineupOptimizerPanel } from './components/LineupDisplay';
import { Logger } from './utils/Logger';
import { DataEnricher } from './data/DataEnricher';
import { ActiveStatusChecker } from './data/ActiveStatusChecker';

const YahooDFSTemplate = () => {
  const [yahooData, setYahooData] = useState(null);
  const [pfrData, setPfrData] = useState(null);
  const [redZoneData, setRedZoneData] = useState(null); // Red zone data map (QB, RB, WR, TE)
  const [fantasyProsData, setFantasyProsData] = useState({ QB: null, RB: null, WR: null, TE: null, DST: null });
  const [recentGamesData, setRecentGamesData] = useState(null); // Weekly data map (single file format)
  const [snapCountData, setSnapCountData] = useState(null);
  const [vegasData, setVegasData] = useState(null);

  // Central data readiness state to control when we run the heavy merge
  const [dataStatus, setDataStatus] = useState({
    yahooLoaded: false,
    pfrLoaded: false,
    redZoneLoaded: false,
    fantasyProsLoaded: false,
    weeklyLoaded: false,
    snapsLoaded: false,
    vegasLoaded: false,
    defenseLoaded: false,
  });

  // Track whether we've already auto-merged this session (core-only vs full),
  // and a lightweight version signature to avoid redundant merges when inputs
  // haven't changed.
  const [mergeMeta, setMergeMeta] = useState({
    hasAutoMergedCore: false,
    hasAutoMergedFull: false,
    yahooVersion: 0,
    pfrVersion: 0,
    redZoneVersion: 0,
    fantasyProsVersion: 0,
    weeklyVersion: 0,
    snapsVersion: 0,
    vegasVersion: 0,
    lastMergeSignature: '',
  });
  const [defenseRankings, setDefenseRankings] = useState(null);
  const [processedData, setProcessedData] = useState(null);
  const [showVegasPaste, setShowVegasPaste] = useState(false);

  const updateDataStatus = (partialStatus) => {
    setDataStatus(prev => ({
      ...prev,
      ...partialStatus,
    }));
  };

  const buildMergeSignature = (meta) => {
    return [
      meta.yahooVersion,
      meta.pfrVersion,
      meta.redZoneVersion,
      meta.fantasyProsVersion,
      meta.weeklyVersion,
      meta.snapsVersion,
      meta.vegasVersion,
    ].join('-');
  };

  const maybeRunFullMerge = (options = {}) => {
    const { autoRun = false, statusOverride = null, metaOverride = null, dataOverrides = {} } = options;

    const effectiveStatus = statusOverride || dataStatus;
    const effectiveMeta = metaOverride || mergeMeta;
    
    // Allow passing fresh data directly to avoid stale closure issues
    const effectiveVegasData = dataOverrides.vegasData !== undefined ? dataOverrides.vegasData : vegasData;
    const effectiveRecentGamesData = dataOverrides.recentGamesData !== undefined ? dataOverrides.recentGamesData : recentGamesData;
    const effectiveSnapCountData = dataOverrides.snapCountData !== undefined ? dataOverrides.snapCountData : snapCountData;
    const effectiveDefenseRankings = dataOverrides.defenseRankings !== undefined ? dataOverrides.defenseRankings : defenseRankings;
    const effectiveRedZoneData = dataOverrides.redZoneData !== undefined ? dataOverrides.redZoneData : redZoneData;

    // Require at minimum Yahoo + PFR + FantasyPros before running the heavy merge
    const hasCoreData =
      effectiveStatus.yahooLoaded &&
      effectiveStatus.pfrLoaded &&
      effectiveStatus.fantasyProsLoaded;

    // Optional enrichments – nice to have but not required for a valid merge
    const hasOptionalData =
      effectiveStatus.weeklyLoaded ||
      effectiveStatus.snapsLoaded ||
      effectiveStatus.vegasLoaded ||
      effectiveStatus.defenseLoaded ||
      effectiveStatus.redZoneLoaded;

    const hasAllOptionalData =
      effectiveStatus.weeklyLoaded &&
      effectiveStatus.snapsLoaded &&
      effectiveStatus.vegasLoaded &&
      effectiveStatus.defenseLoaded;

    // Only run automatically when we have all core feeds.
    // Weekly/snaps/vegas can still be missing; we treat them as enrichments.
    if (!hasCoreData) {
      if (autoRun) {
        Logger.debug('maybeRunFullMerge: Skipping auto-run, core data not ready yet.', effectiveStatus);
      }
      return;
    }

    // For auto-run, allow at most two automatic merges per session:
    // 1) After core feeds are ready (core-only auto-merge)
    // 2) Once all optional feeds are also loaded (full-data auto-merge)
    if (autoRun) {
      if (!effectiveMeta.hasAutoMergedCore) {
        // First auto-merge: core data is ready. Proceed.
        Logger.info('Auto-running full merge: core data ready');
      } else if (!effectiveMeta.hasAutoMergedFull && hasAllOptionalData) {
        // Second auto-merge: all optional enrichments are now present.
        Logger.info('Auto-running full merge: all optional feeds loaded');
      } else {
        Logger.debug('maybeRunFullMerge: Skipping auto-run, already auto-merged for this state.', {
          hasAutoMergedCore: effectiveMeta.hasAutoMergedCore,
          hasAutoMergedFull: effectiveMeta.hasAutoMergedFull,
          hasAllOptionalData,
        });
        return;
      }
    }

    // Build a simple signature of input versions; if nothing changed since the
    // last merge, skip re-running the heavy merge.
    const nextSignature = buildMergeSignature(effectiveMeta);
    if (!autoRun && processedData && nextSignature === effectiveMeta.lastMergeSignature) {
      Logger.info('maybeRunFullMerge: Skipping manual merge, inputs have not changed since last merge.');
      return;
    }

    // At this point, we have at least Yahoo + PFR + FantasyPros.
    // If this was a user-initiated action (e.g., Run Full Analysis button),
    // we also allow a manual override to re-run using the latest data.
    if (!autoRun && !processedData) {
      Logger.info('Running initial full merge (manual trigger)');
    } else if (!autoRun && processedData) {
      Logger.info('Re-running full merge with updated data (manual trigger)');
    }

    const merged = DataMerger.performMerge(
      yahooData,
      pfrData,
      fantasyProsData,
      effectiveVegasData,
      effectiveDefenseRankings,
      effectiveRecentGamesData,
      effectiveSnapCountData
    );
    
    // Enrich with role stability metrics (V2 scoring pipeline) and red zone data
    const enriched = DataEnricher.enrich(merged, effectiveSnapCountData, effectiveRecentGamesData, effectiveRedZoneData);
    
    // Check active status (placeholder for API integration)
    ActiveStatusChecker.checkActiveStatus(enriched).then(finalData => {
      setProcessedData(finalData);
      Logger.info(`✓ Data enriched with role stability metrics (${finalData.length} players)`);
    }).catch(err => {
      // Fallback to enriched data without status check
      Logger.warn('Active status check failed, using enriched data:', err.message);
      setProcessedData(enriched);
    });

    // Update merge metadata after a successful merge
    setMergeMeta(prev => ({
      ...prev,
      hasAutoMergedCore: autoRun ? true : prev.hasAutoMergedCore,
      hasAutoMergedFull: autoRun && hasAllOptionalData ? true : prev.hasAutoMergedFull,
      lastMergeSignature: nextSignature,
    }));

    // Once we have a successful merge with all feeds (including optional),
    // we can log a concise readiness summary.
    if (hasAllOptionalData) {
      Logger.info('✓ All data feeds loaded (Yahoo, PFR, FantasyPros, Weekly, Snaps, Defense, Vegas). Merge complete.');
    } else {
      Logger.info('✓ Core data merged (Yahoo, PFR, FantasyPros). Optional feeds may still be loading.');
    }
  };

  const handleYahooUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const data = await FileProcessor.readExcelFile(file);
      Logger.info(`✓ Yahoo file loaded: ${data.length} players`);
      setYahooData(data);

      // Build up-to-date status + meta snapshots for orchestration
      const nextStatus = { ...dataStatus, yahooLoaded: true };
      const nextMeta = {
        ...mergeMeta,
        yahooVersion: mergeMeta.yahooVersion + 1,
      };

      setDataStatus(nextStatus);
      setMergeMeta(nextMeta);

      // Yahoo is a core feed – try to auto-run merge when all core data is present
      maybeRunFullMerge({ autoRun: true, statusOverride: nextStatus, metaOverride: nextMeta });
    } catch (err) {
      Logger.error('Error reading Yahoo file:', err.message);
    }
  };

  const handlePFRUpload = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    
    Logger.info(`\n===== STEP 2 UPLOAD: Processing ${files.length} files =====`);
    
    let pfrFile = null;
    const redZoneFiles = [];
    
    // Separate PFR file from red zone CSV files
    for (const file of files) {
      if (FileProcessor.isRedZoneFile(file.name)) {
        const position = FileProcessor.detectRedZonePosition(file.name);
        if (position) {
          redZoneFiles.push({ file, position });
          Logger.info(`  Red Zone file detected: ${file.name} → ${position}`);
        } else {
          Logger.warn(`  Red Zone file ${file.name}: Could not detect position`);
        }
      } else {
        // Assume non-CSV or non-red-zone file is the PFR file
        pfrFile = file;
        Logger.info(`  PFR file detected: ${file.name}`);
      }
    }
    
    let nextStatus = { ...dataStatus };
    let nextMeta = { ...mergeMeta };
    let newRedZoneData = null;
    
    try {
      // Process PFR file if present
      if (pfrFile) {
        const data = await FileProcessor.readExcelFile(pfrFile, { isPFR: true });
        Logger.info(`✓ PFR file loaded: ${data.length} players`);
        setPfrData(data);
        nextStatus.pfrLoaded = true;
        nextMeta.pfrVersion = mergeMeta.pfrVersion + 1;
      }
      
      // Process red zone files if present
      if (redZoneFiles.length > 0) {
        Logger.info(`\nProcessing ${redZoneFiles.length} red zone files...`);
        const filesToProcess = redZoneFiles.map(({ file, position }) => ({ file, position }));
        
        // Use the RedZoneProcessor to parse all files
        const { RedZoneProcessor } = await import('./utils/RedZoneProcessor');
        newRedZoneData = await RedZoneProcessor.processRedZoneFiles(filesToProcess);
        
        const playerCount = Object.keys(newRedZoneData).length;
        Logger.info(`✓ Red Zone data loaded: ${playerCount} players from ${redZoneFiles.length} files`);
        
        // Log position breakdown
        const positionCounts = { QB: 0, RB: 0, WR: 0, TE: 0 };
        Object.values(newRedZoneData).forEach(p => {
          if (p.position && positionCounts[p.position] !== undefined) {
            positionCounts[p.position]++;
          }
        });
        Logger.info(`  QB: ${positionCounts.QB}, RB: ${positionCounts.RB}, WR: ${positionCounts.WR}, TE: ${positionCounts.TE}`);
        
        setRedZoneData(newRedZoneData);
        nextStatus.redZoneLoaded = true;
        nextMeta.redZoneVersion = mergeMeta.redZoneVersion + 1;
      }
      
      setDataStatus(nextStatus);
      setMergeMeta(nextMeta);
      
      // Try to auto-run merge when core data is present
      maybeRunFullMerge({ 
        autoRun: true, 
        statusOverride: nextStatus, 
        metaOverride: nextMeta,
        dataOverrides: newRedZoneData ? { redZoneData: newRedZoneData } : {}
      });
      
    } catch (err) {
      Logger.error('Error processing Step 2 files:', err.message);
    }
  };

  const handleDefenseRankingsUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const data = await FileProcessor.readExcelFile(file);
      const rankings = DataProcessors.DefenseRankingsProcessor.parseDefenseRankings(data);
      Logger.info(`✓ Defense rankings loaded! Found ${Object.keys(rankings).length} teams.`);
      setDefenseRankings(rankings);

      const nextStatus = { ...dataStatus, defenseLoaded: true };
      const nextMeta = { ...mergeMeta };

      setDataStatus(nextStatus);
      setMergeMeta(nextMeta);

      // Defense rankings enrich the merge but are not required to start it.
      // Safe to auto-run merge when core data (and possibly other enrichments) are ready.
      maybeRunFullMerge({ autoRun: true, statusOverride: nextStatus, metaOverride: nextMeta, dataOverrides: { defenseRankings: rankings } });
    } catch (err) {
      Logger.error('Error loading defense rankings:', err.message);
    }
  };

  const handleFantasyProsMultiUpload = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;
    
    Logger.info(`\n===== FANTASYPROS UPLOAD: Processing ${files.length} files =====`);
    const updatedFPData = { ...fantasyProsData };
    const processedFiles = [];
    const failedFiles = [];
    
    try {
      await Promise.all(files.map(async (file) => {
        try {
          const data = await FileProcessor.readExcelFile(file);
          const filteredData = data.filter(row => row.Player || row['Player Name'] || row.Name);
          
          if (filteredData.length === 0) {
            Logger.warn(`⚠ File "${file.name}": No player data found`);
            failedFiles.push({ name: file.name, reason: 'No player data' });
            return;
          }
          
          // Try to detect position from data first, then filename
          let position = FileProcessor.detectPositionFromData(filteredData);
          if (!position) {
            position = FileProcessor.detectPositionFromFilename(file.name);
          }
          
          if (!position) {
            Logger.warn(`⚠ File "${file.name}": Could not detect position. Tried data and filename.`);
            Logger.warn(`   Sample row keys:`, Object.keys(filteredData[0] || {}));
            Logger.warn(`   Filename: "${file.name}"`);
            failedFiles.push({ name: file.name, reason: 'Position not detected' });
            return;
          }
          
          const playerData = filteredData.map(row => ({
            player: row.Player || row['Player Name'] || row.Name || '',
            fpts: row.FPTS || row['Fantasy Points'] || row.Proj || row.Points || 0
          }));
          
          updatedFPData[position] = playerData;
          processedFiles.push({ name: file.name, position, count: playerData.length });
          Logger.info(`✓ File "${file.name}": Detected as ${position}, loaded ${playerData.length} players`);
        } catch (fileErr) {
          Logger.error(`✗ File "${file.name}": Error - ${fileErr.message}`);
          failedFiles.push({ name: file.name, reason: fileErr.message });
        }
      }));
      
      const loadedPositions = Object.keys(updatedFPData).filter(pos => updatedFPData[pos] !== null);
      Logger.info(`\n===== FANTASYPROS SUMMARY =====`);
      Logger.info(`Files processed: ${processedFiles.length}/${files.length}`);
      Logger.info(`Positions loaded: ${loadedPositions.length} (${loadedPositions.join(', ')})`);
      
      if (failedFiles.length > 0) {
        Logger.warn(`\nFailed files (${failedFiles.length}):`);
        failedFiles.forEach(f => Logger.warn(`  - "${f.name}": ${f.reason}`));
      }
      
      setFantasyProsData(updatedFPData);

      const nextStatus = { ...dataStatus, fantasyProsLoaded: loadedPositions.length > 0 };
      const nextMeta = {
        ...mergeMeta,
        fantasyProsVersion: mergeMeta.fantasyProsVersion + 1,
      };

      setDataStatus(nextStatus);
      setMergeMeta(nextMeta);

      // FantasyPros is a core feed – try to auto-run merge when all core data is present
      maybeRunFullMerge({ autoRun: true, statusOverride: nextStatus, metaOverride: nextMeta });
    } catch (err) {
      Logger.error('Error loading FantasyPros data:', err.message);
    }
  };

  const handleWeeklyDataUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) {
      Logger.warn('⚠️  No file selected for weekly data upload');
      return;
    }
    
    try {
      const data = await FileProcessor.readExcelFile(file);
      const weeklyMap = DataProcessors.WeeklyDataProcessor.parseWeeklyData(data);
      
      setRecentGamesData(weeklyMap);

      const nextStatus = { ...dataStatus, weeklyLoaded: true };
      const nextMeta = {
        ...mergeMeta,
        weeklyVersion: mergeMeta.weeklyVersion + 1,
      };

      setDataStatus(nextStatus);
      setMergeMeta(nextMeta);

      // Weekly data is an enrichment – safe to auto-run merge when core data is ready
      maybeRunFullMerge({ autoRun: true, statusOverride: nextStatus, metaOverride: nextMeta, dataOverrides: { recentGamesData: weeklyMap } });
      
      const playersWithData = Object.keys(weeklyMap).filter(name => weeklyMap[name].games > 0).length;
      Logger.info(`✓ Weekly data loaded: ${Object.keys(weeklyMap).length} players (${playersWithData} with games)`);
    } catch (err) {
      Logger.error('❌ Error loading weekly data:', err.message);
    }
  };

  const handleSnapCountUpload = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const data = await FileProcessor.readExcelFile(file);
      const snapMap = DataProcessors.SnapCountProcessor.parseSnapCounts(data);
      Logger.info(`✓ Snap counts loaded: ${Object.keys(snapMap).length} players`);
      setSnapCountData(snapMap);

      const nextStatus = { ...dataStatus, snapsLoaded: true };
      const nextMeta = {
        ...mergeMeta,
        snapsVersion: mergeMeta.snapsVersion + 1,
      };

      setDataStatus(nextStatus);
      setMergeMeta(nextMeta);

      // Snap counts are an enrichment – safe to auto-run merge when core data is ready
      maybeRunFullMerge({ autoRun: true, statusOverride: nextStatus, metaOverride: nextMeta, dataOverrides: { snapCountData: snapMap } });
    } catch (err) {
      Logger.error('Error loading snap counts:', err.message);
    }
  };

  const handleVegasPaste = (e) => {
    const pastedText = e.target.value;
    if (!pastedText.trim()) return;
    try {
      const vegasMap = DataProcessors.VegasDataFetcher.parseFromPaste(pastedText);
      Logger.info(`✓ Vegas lines loaded! Found ${Object.keys(vegasMap).length} teams.`);
      setVegasData(vegasMap);

      const nextStatus = { ...dataStatus, vegasLoaded: true };
      const nextMeta = {
        ...mergeMeta,
        vegasVersion: mergeMeta.vegasVersion + 1,
      };

      setDataStatus(nextStatus);
      setMergeMeta(nextMeta);

      // Vegas is an enrichment – safe to auto-run merge when core data is ready
      // Pass vegasMap directly to avoid stale closure
      maybeRunFullMerge({ autoRun: true, statusOverride: nextStatus, metaOverride: nextMeta, dataOverrides: { vegasData: vegasMap } });
      setShowVegasPaste(false);
    } catch (err) {
      Logger.error('Error parsing Vegas data:', err.message);
    }
  };

  // Calculate current NFL week based on date
  const getNFLWeek = () => {
    const now = new Date();
    const year = now.getFullYear();

    // NFL season typically starts first Thursday after Labor Day (early September)
    // Week 1 starts around Sept 5-12
    // Using Sept 5 as baseline start date
    const seasonStart = new Date(year, 8, 5); // Month is 0-indexed, so 8 = September

    // If current date is before season start, assume previous year's season or pre-season
    if (now < seasonStart) {
      // Assume late-season from previous year (playoffs around week 18-21)
      return 18;
    }

    // Calculate weeks since season start
    const daysSinceStart = Math.floor((now - seasonStart) / (1000 * 60 * 60 * 24));
    const week = Math.floor(daysSinceStart / 7) + 1;

    // Cap at week 18 (regular season) + 4 playoffs = 22
    return Math.min(week, 22);
  };

  const downloadExcel = () => {
    if (!processedData) {
      Logger.warn('Cannot download: Please upload Yahoo and PFR data first!');
      return;
    }
    Logger.info('✓ Generating Excel file...');
    const wb = ExcelExporter.createWorkbook(processedData, vegasData, recentGamesData, snapCountData);

    const week = getNFLWeek();
    const filename = `Yahoo_DFS_Week${week}_Complete.xlsx`;

    XLSX.writeFile(wb, filename);
    Logger.info(`✓ Excel file downloaded: ${filename}`);
  };

  const fpCount = Object.values(fantasyProsData).filter(d => d !== null).length;
  // Weekly data format: single map with all players
  const recentGamesCount = recentGamesData && typeof recentGamesData === 'object' && !Array.isArray(recentGamesData) 
    ? Object.keys(recentGamesData).length 
    : 0;
  const matchRate = processedData ? ((processedData.filter(p => p.pfr_matched).length / processedData.length) * 100).toFixed(0) : 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-100 to-blue-100 p-6">
      <div className="max-w-7xl mx-auto">
        <div className="bg-white rounded-xl shadow-2xl p-8 border-2 border-gray-200">
          <h1 className="text-4xl font-bold mb-2 text-gray-900">Yahoo DFS Template Builder</h1>
          <p className="text-base text-gray-700 mb-6 font-medium">Refactored & Optimized</p>

          <div className="grid lg:grid-cols-8 gap-4 mb-6">
            {/* Core data (required for scoring & optimization) */}
            <UploadCard title="Step 1 (Required): Yahoo Salaries" step="Upload" color="purple" onUpload={handleYahooUpload} data={yahooData} count={yahooData?.length} />
            <UploadCard 
              title="Step 2 (Required): PFR + Red Zone" 
              step="Upload 5" 
              color="blue" 
              onUpload={handlePFRUpload} 
              data={pfrData} 
              count={pfrData ? `${pfrData.length} + ${redZoneData ? Object.keys(redZoneData).length : 0} RZ` : 0} 
              multiple={true}
              helpUrl="https://www.pro-football-reference.com/years/2025/fantasy.htm" 
            />
            <UploadCard title="Step 3 (Required): FantasyPros Projections" step="Upload 5" color="yellow" onUpload={handleFantasyProsMultiUpload} data={fpCount > 0} count={`${fpCount}/5`} multiple={true} helpUrl="https://www.fantasypros.com/nfl/projections/qb.php" />

            {/* Enrichment data (optional but recommended) */}
            <UploadCard 
              title="Step 4 (Optional): Weekly Performance" 
              step="1 file" 
              color="purple" 
              onUpload={handleWeeklyDataUpload} 
              data={recentGamesCount > 0} 
              count={recentGamesCount > 0 ? `${recentGamesCount} players` : '0 players'} 
              multiple={false} 
              helpUrl="https://www.fantasypros.com/nfl/reports/leaders/ppr.php?year=2025" 
            />
            <UploadCard title="Step 5 (Optional): Snap Counts" step="Upload" color="pink" onUpload={handleSnapCountUpload} data={snapCountData} count={snapCountData ? Object.keys(snapCountData).length : 0} helpUrl="https://www.fantasypros.com/nfl/reports/snap-counts/" />
            <UploadCard title="Step 6 (Optional): Defense Rankings" step="Upload" color="indigo" onUpload={handleDefenseRankingsUpload} data={defenseRankings} count={defenseRankings ? Object.keys(defenseRankings).length : 0} helpUrl="https://www.fantasypros.com/nfl/points-allowed.php" />
            <VegasCard onTogglePaste={() => setShowVegasPaste(!showVegasPaste)} vegasData={vegasData} helpUrl="https://eatdrinkandsleepfootball.com/fantasy/vegas-odds.html" />
            <DownloadCard onDownload={downloadExcel} processedData={processedData} matchRate={matchRate} />
          </div>

          {showVegasPaste && <VegasPasteArea onPaste={handleVegasPaste} />}
          <StatsCard processedData={processedData} />
          {processedData && <LineupOptimizerPanel processedData={processedData} />}
          {processedData && (
            <div className="bg-green-100 border-4 border-green-500 rounded-lg p-6 shadow-md">
              <h3 className="font-bold text-xl mb-3 text-green-900">✓ Ready!</h3>
              <p className="text-base text-gray-800 font-medium">All data merged. Analyze scores above, generate lineups, or download Excel file.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default YahooDFSTemplate;

