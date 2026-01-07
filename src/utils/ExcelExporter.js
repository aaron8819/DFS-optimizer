import * as XLSX from 'xlsx';
import { CashScoreCalculator } from '../scoring/CashScoreCalculator.js';

export const ExcelExporter = {
  createWorkbook: (processedData, vegasData, recentGamesData, snapCountData) => {
    const wb = XLSX.utils.book_new();
    
    // Calculate data context for dynamic scaling (once for all players)
    const dataContext = CashScoreCalculator.calculateDataContext(processedData);
    
    const dataRows = processedData.map(player => {
      const scores = CashScoreCalculator.calculatePlayerScores(player, { dataContext });
      const fullData = { ...player, ...scores };
      
      return {
        Player: fullData.player_name,
        Pos: fullData.position,
        Team: fullData.team,
        Opp: fullData.opponent,
        Location: fullData.home_away,
        Salary: fullData.salary,
        Proj: parseFloat(fullData.projected_points.toFixed(1)),
        Floor: parseFloat(fullData.floor_points.toFixed(1)),
        Value: parseFloat(fullData.value.toFixed(2)),
        FloorVal: parseFloat(fullData.floor_value.toFixed(2)),
        'Cash Score': parseFloat(fullData.cash_score.toFixed(0)),
        Tier: fullData.cash_tier,
        Total: fullData.game_total,
        Spread: fullData.spread,
        'Team Implied': fullData.team_total,
        'Opp Rank': fullData.opp_rank_vs_pos,
        'Proj Low': parseFloat((fullData.projection_low || 0).toFixed(1)),
        'Proj High': parseFloat((fullData.projection_high || 0).toFixed(1)),
        'Uncertainty': parseFloat((fullData.uncertainty_multiplier || 1).toFixed(2)),
        'L4 Avg': fullData.last_4_avg,
        'L4 Floor': fullData.last_4_min,
        'L4 Stdev': fullData.last_4_stdev,
        'Snap%': fullData.snap_pct_season,
        'Snap% L3': fullData.snap_pct_last_3,
        'Tch/G': parseFloat((fullData.touches_per_game || 0)),
        'Tgt/G': parseFloat((fullData.targets_per_game || 0)),
        'FPts/G': parseFloat((fullData.fant_ppg || 0)),
        GP: fullData.games_played,
        GS: fullData.games_started,
        Age: fullData.age,
        PassCmp: fullData.pass_completions,
        PassAtt: fullData.pass_attempts,
        PassYds: fullData.pass_yards,
        PassTD: fullData.pass_td,
        PassINT: fullData.pass_int,
        RushAtt: fullData.rush_att_season,
        RushYds: fullData.rush_yards,
        RushYPA: parseFloat((fullData.rush_ypa || 0).toFixed(1)),
        RushTD: fullData.rush_td,
        Targets: fullData.targets_season,
        Rec: fullData.receptions_season,
        RecYds: fullData.rec_yards,
        RecYPR: parseFloat((fullData.rec_ypr || 0).toFixed(1)),
        RecTD: fullData.rec_td,
        Fum: fullData.fumbles,
        FumLost: fullData.fumbles_lost,
        TotalTD: fullData.total_tds_season,
        FPts: parseFloat((fullData.season_fant_pt || 0).toFixed(1)),
        PPR: parseFloat((fullData.season_ppr || 0).toFixed(1)),
        VBD: fullData.vbd,
        PosRank: fullData.position_rank
      };
    });

    const ws = XLSX.utils.json_to_sheet(dataRows);
    ws['!cols'] = Array(51).fill({ wch: 10 }); // Updated for uncertainty columns
    XLSX.utils.book_append_sheet(wb, ws, 'Week_15');
    
    const matchedCount = processedData.filter(p => p.pfr_matched && p.pfr_matched !== 'N/A (DEF)').length;
    const fpMatchedCount = processedData.filter(p => p.fp_matched).length;
    const recentMatchedCount = processedData.filter(p => p.recent_matched).length;
    const snapMatchedCount = processedData.filter(p => p.snap_matched).length;
    
    const instructions = [
      ['YAHOO DFS WEEK 15 - CASH GAME TEMPLATE'],
      [''],
      ['DATA SUMMARY:'],
      [`Total Players: ${processedData.length}`],
      [`PFR: ${matchedCount} | FP: ${fpMatchedCount} | Recent: ${recentMatchedCount} | Snaps: ${snapMatchedCount}`],
      [`Vegas: ${vegasData ? Object.keys(vegasData).length : 0} teams`]
    ];
    
    const wsInstructions = XLSX.utils.aoa_to_sheet(instructions);
    XLSX.utils.book_append_sheet(wb, wsInstructions, 'Guide');
    
    return wb;
  }
};

