import React from 'react';
import { LineupOptimizer } from '../utils/LineupOptimizer';
import { ConstraintValidator } from '../optimizer/ConstraintValidator';
import { TopPlaysPanel } from './TopPlaysPanel';

// Helper to check if a player is locked
const isPlayerLocked = (player, lockedPlayers) => {
  if (!lockedPlayers || lockedPlayers.length === 0) return false;
  return lockedPlayers.some(locked => 
    locked.name === player.player_name &&
    locked.position === player.position &&
    locked.team === player.team
  );
};

// Helper to check if position is defense
const isDefensePosition = (position) => {
  return position === 'DEF' || position === 'DST' || position === 'D/ST';
};

// Tier badge colors
const getTierBadge = (tier) => {
  switch (tier) {
    case 'LOCK':
      return { bg: 'bg-green-600', text: 'text-white', label: 'LOCK' };
    case 'CORE':
      return { bg: 'bg-blue-600', text: 'text-white', label: 'CORE' };
    case 'FRINGE':
      return { bg: 'bg-yellow-500', text: 'text-gray-900', label: 'FRINGE' };
    case 'FADE':
      return { bg: 'bg-red-500', text: 'text-white', label: 'FADE' };
    default:
      return { bg: 'bg-gray-400', text: 'text-white', label: tier || '—' };
  }
};

// ============================================================================
// SELECTION INSIGHT TOOLTIP - Why this player was selected
// ============================================================================
const SelectionInsightTooltip = ({ player, explanation, isVisible }) => {
  if (!isVisible || !explanation) return null;

  const floorMultiplier = { QB: 0.70, RB: 0.65, WR: 0.60, TE: 0.55, DEF: 0.50, DST: 0.50 }[player.position] || 0.60;
  const projection = player.projected_points || player.yahoo_projection || 0;
  const floorPts = explanation.floorPoints || (projection * floorMultiplier);
  const floorPct = projection > 0 ? ((floorPts / projection) * 100).toFixed(0) : 0;
  
  return (
    <div className="absolute z-50 left-0 right-0 mt-1 bg-white border-2 border-gray-300 rounded-lg shadow-xl p-3 text-xs">
      {/* Header with Cash Score */}
      <div className="flex justify-between items-center mb-2 pb-2 border-b border-gray-200">
        <span className="font-bold text-gray-800">Why This Player?</span>
        <span className="font-bold text-purple-700">
          Cash Score: {(explanation.cashScore || player.cash_score || 0).toFixed(0)}
          <span className="text-gray-500 ml-1">
            (Top {(100 - (explanation.cashScorePercentile || 50)).toFixed(0)}%)
          </span>
        </span>
      </div>

      {/* Key Metrics */}
      <div className="grid grid-cols-3 gap-2 mb-2 text-center">
        <div className="bg-blue-50 rounded p-1">
          <div className="text-gray-600">Projection</div>
          <div className="font-bold text-blue-700">{projection.toFixed(1)}</div>
        </div>
        <div className="bg-green-50 rounded p-1">
          <div className="text-gray-600">Floor Pts</div>
          <div className="font-bold text-green-700">{floorPts.toFixed(1)} <span className="text-xs text-gray-500">({floorPct}%)</span></div>
        </div>
        <div className="bg-orange-50 rounded p-1">
          <div className="text-gray-600">Salary</div>
          <div className="font-bold text-orange-700">${(player.salary || 0).toFixed(0)}</div>
        </div>
      </div>

      {/* Selection Reasons */}
      {explanation.reasons && explanation.reasons.length > 0 && (
        <div className="mb-2">
          <div className="font-semibold text-gray-700 mb-1">Selection Factors:</div>
          <ul className="space-y-0.5">
            {explanation.reasons.slice(0, 3).map((reason, idx) => (
              <li key={idx} className="text-gray-600 flex items-start gap-1">
                <span className="text-green-500">✓</span>
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Margin Over Alternative */}
      {explanation.projectionDiffVsNext !== undefined && explanation.projectionDiffVsNext !== null && (
        <div className="mb-2 text-gray-600">
          <span className="font-semibold">vs Next Best: </span>
          <span className={explanation.projectionDiffVsNext > 0 ? 'text-green-600 font-bold' : 'text-gray-500'}>
            {explanation.projectionDiffVsNext > 0 ? '+' : ''}{explanation.projectionDiffVsNext.toFixed(1)} pts
          </span>
          {explanation.projectionDiffVsNext > 3 && <span className="ml-1 text-green-600">(clear edge)</span>}
          {explanation.projectionDiffVsNext > 0 && explanation.projectionDiffVsNext <= 1 && <span className="ml-1 text-yellow-600">(close call)</span>}
        </div>
      )}

      {/* Top Alternatives */}
      {explanation.alternatives && explanation.alternatives.length > 0 && (
        <div>
          <div className="font-semibold text-gray-700 mb-1">Top Alternatives:</div>
          <div className="space-y-1">
            {explanation.alternatives.slice(0, 2).map((alt, idx) => {
              const altFloor = alt.floorPoints || ((alt.projection || 0) * floorMultiplier);
              return (
                <div key={idx} className="flex justify-between text-gray-600 bg-gray-50 rounded px-2 py-1">
                  <span className="font-medium">{alt.name}</span>
                  <span>
                    ${alt.salary?.toFixed(0)} • {alt.projection?.toFixed(1)} pts • Floor: {altFloor.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// SWAP PANEL COMPONENT - Click to swap (no hover preview)
// ============================================================================
const SwapPanel = ({ 
  currentPlayer, 
  alternatives, 
  availableBudget,
  onSwap, 
  onClose,
  sortMode,
  onSortChange 
}) => {
  const currentProj = currentPlayer.projected_points || currentPlayer.yahoo_projection || 0;
  const currentSalary = currentPlayer.salary || 0;
  const maxAffordable = currentSalary + availableBudget;

  // Enrich and categorize alternatives
  const enrichedAlternatives = React.useMemo(() => {
    return alternatives.map(alt => {
      const altProj = alt.projected_points || alt.yahoo_projection || 0;
      const altSalary = alt.salary || 0;
      const projDiff = altProj - currentProj;
      const salaryDiff = altSalary - currentSalary;
      const canAfford = altSalary <= maxAffordable;
      const floorMultiplier = { QB: 0.70, RB: 0.65, WR: 0.60, TE: 0.55, DEF: 0.50, DST: 0.50 }[alt.position] || 0.60;
      const floorPts = alt.floor_points || (altProj * floorMultiplier);
      
      return {
        ...alt,
        projDiff,
        salaryDiff,
        canAfford,
        floorPts,
        overBudgetBy: canAfford ? 0 : altSalary - maxAffordable,
        category: projDiff > 1 ? 'upgrade' : projDiff >= -1 ? 'sidegrade' : 'downgrade'
      };
    });
  }, [alternatives, currentProj, currentSalary, maxAffordable]);

  // Sort alternatives
  const sortedAlternatives = React.useMemo(() => {
    return [...enrichedAlternatives].sort((a, b) => {
      // Always put affordable options first
      if (a.canAfford !== b.canAfford) return a.canAfford ? -1 : 1;
      
      switch (sortMode) {
        case 'upgrade':
          return b.projDiff - a.projDiff;
        case 'projection':
          return (b.projected_points || 0) - (a.projected_points || 0);
        case 'floor':
          return b.floorPts - a.floorPts;
        case 'salary-low':
          return a.salary - b.salary;
        case 'cash':
          return (b.cash_score || 0) - (a.cash_score || 0);
        default:
          return b.projDiff - a.projDiff;
      }
    });
  }, [enrichedAlternatives, sortMode]);

  // Group by category
  const upgrades = sortedAlternatives.filter(a => a.category === 'upgrade');
  const sidegrades = sortedAlternatives.filter(a => a.category === 'sidegrade');
  const downgrades = sortedAlternatives.filter(a => a.category === 'downgrade');

  const renderAlternativeRow = (alt) => {
    const tierBadge = getTierBadge(alt.cash_tier || alt.cashTier);
    const projDiffText = alt.projDiff >= 0 ? `+${alt.projDiff.toFixed(1)}` : alt.projDiff.toFixed(1);
    const salaryDiffText = alt.salaryDiff >= 0 ? `+$${alt.salaryDiff}` : `-$${Math.abs(alt.salaryDiff)}`;
    
    return (
      <div
        key={`${alt.player_name}-${alt.team}`}
        className={`p-3 rounded-lg border-2 transition-colors ${
          alt.canAfford 
            ? 'bg-white hover:bg-blue-50 hover:border-blue-400 border-gray-200 cursor-pointer' 
            : 'bg-gray-100 border-gray-200 opacity-50'
        }`}
        onClick={() => alt.canAfford && onSwap(alt)}
      >
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="font-bold text-gray-900">{alt.player_name}</span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${tierBadge.bg} ${tierBadge.text}`}>
                {tierBadge.label}
              </span>
              {!alt.canAfford && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700">
                  OVER ${alt.overBudgetBy.toFixed(0)}
                </span>
              )}
            </div>
            <div className="text-xs text-gray-600 mt-0.5">
              {alt.team} vs {alt.opponent} • ${alt.salary}
            </div>
          </div>
          
          <div className="flex items-center gap-4 text-sm">
            <div className={`text-center ${alt.projDiff > 0 ? 'text-green-600' : alt.projDiff < -1 ? 'text-red-600' : 'text-gray-600'}`}>
              <div className="font-bold">{projDiffText}</div>
              <div className="text-[10px] text-gray-500">pts</div>
            </div>
            
            <div className={`text-center ${alt.salaryDiff < 0 ? 'text-green-600' : alt.salaryDiff > 0 ? 'text-amber-600' : 'text-gray-600'}`}>
              <div className="font-bold">{salaryDiffText}</div>
              <div className="text-[10px] text-gray-500">salary</div>
            </div>
            
            <div className="text-center text-gray-700">
              <div className="font-bold">{alt.floorPts.toFixed(1)}</div>
              <div className="text-[10px] text-gray-500">floor</div>
            </div>
            
            {alt.canAfford && (
              <button className="px-3 py-1.5 bg-blue-600 text-white text-xs font-bold rounded hover:bg-blue-700">
                Select
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderSection = (title, players, borderColor, emoji) => {
    if (players.length === 0) return null;
    return (
      <div className="mb-4">
        <div className={`text-xs font-bold text-gray-700 mb-2 flex items-center gap-1 border-l-4 ${borderColor} pl-2`}>
          {emoji} {title} ({players.length})
        </div>
        <div className="space-y-2">
          {players.slice(0, 5).map(alt => renderAlternativeRow(alt))}
          {players.length > 5 && (
            <div className="text-xs text-gray-500 text-center py-1">
              +{players.length - 5} more options
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="bg-slate-50 border-2 border-blue-500 rounded-lg p-4 mt-2 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-gray-300">
        <div>
          <div className="font-bold text-gray-900">
            Swap: {currentPlayer.player_name} (${currentSalary})
          </div>
          <div className="text-sm text-gray-600">
            Budget available: <span className="font-bold text-green-600">${maxAffordable.toFixed(0)}</span>
          </div>
        </div>
        <button
          onClick={onClose}
          className="p-2 hover:bg-gray-200 rounded-full transition-colors"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Sort controls */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <span className="text-xs font-semibold text-gray-600">Sort:</span>
        {[
          { key: 'upgrade', label: 'Best Upgrade' },
          { key: 'projection', label: 'Projection' },
          { key: 'floor', label: 'Floor' },
          { key: 'salary-low', label: 'Salary ↓' },
          { key: 'cash', label: 'Cash Score' }
        ].map(({ key, label }) => (
          <button
            key={key}
            onClick={() => onSortChange(key)}
            className={`px-2 py-1 text-xs rounded transition-colors ${
              sortMode === key
                ? 'bg-blue-600 text-white'
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Grouped alternatives */}
      <div className="max-h-80 overflow-y-auto">
        {renderSection('UPGRADES', upgrades, 'border-green-500', '📈')}
        {renderSection('SIDEGRADES', sidegrades, 'border-yellow-500', '↔️')}
        {renderSection('BUDGET OPTIONS', downgrades, 'border-gray-400', '💰')}
        
        {sortedAlternatives.length === 0 && (
          <div className="text-center text-gray-500 py-8">
            No alternatives available for this position
          </div>
        )}
      </div>
    </div>
  );
};

export const LineupCard = ({ 
  lineup, 
  stats, 
  strategy, 
  index,
  lockedPlayers = [],
  processedData = null,
  onLineupChange = null,
  originalLineup = null,
  onReset = null,
  explanation = null,
  onLockPlayer = null,
  onUnlockPlayer = null,
  canLockPlayer = null,
  onReoptimize = null,
  isOptimizing = false
}) => {
  const [localLineup, setLocalLineup] = React.useState(lineup);
  const [swapPanelPlayer, setSwapPanelPlayer] = React.useState(null); // Player currently being swapped
  const [hasChanges, setHasChanges] = React.useState(false);
  const [swapSortMode, setSwapSortMode] = React.useState('upgrade'); // Sort mode for swap panel

  // Update local lineup when prop changes
  React.useEffect(() => {
    setLocalLineup(lineup);
    setHasChanges(false);
    setSwapPanelPlayer(null);
  }, [lineup]);

  // Check if lineup has changed from original
  React.useEffect(() => {
    if (originalLineup) {
      const isDifferent = JSON.stringify(localLineup.map(p => p.player_name).sort()) !== 
                         JSON.stringify(originalLineup.map(p => p.player_name).sort());
      setHasChanges(isDifferent);
    }
  }, [localLineup, originalLineup]);

  // Get available alternatives for a player
  const getSwapAlternatives = (player) => {
    if (!processedData || !player) return [];

    const position = player.position;
    
    // Check if this is a FLEX position
    // Sort the same way as the display code (by floor_value descending) to ensure consistent indexing
    const rbs = localLineup.filter(p => p.position === 'RB').sort((a, b) => (b.floor_value || 0) - (a.floor_value || 0));
    const wrs = localLineup.filter(p => p.position === 'WR').sort((a, b) => (b.floor_value || 0) - (a.floor_value || 0));
    const tes = localLineup.filter(p => p.position === 'TE');
    
    // Use findIndex with name matching for reliable comparison (indexOf uses reference equality)
    const findPlayerIndex = (arr, p) => arr.findIndex(x => x.player_name === p.player_name && x.team === p.team);
    
    const isFlexPosition = (
      (position === 'RB' && rbs.length > 2 && findPlayerIndex(rbs, player) >= 2) ||
      (position === 'WR' && wrs.length > 3 && findPlayerIndex(wrs, player) >= 3) ||
      (position === 'TE' && tes.length > 1 && findPlayerIndex(tes, player) >= 1)
    );

    // Get all eligible players
    return processedData.filter(p => {
      // Position match (or FLEX eligibility)
      const posMatch = isDefensePosition(position) 
        ? isDefensePosition(p.position)
        : isFlexPosition 
          ? (p.position === 'RB' || p.position === 'WR' || p.position === 'TE')
          : p.position === position;
      
      // Not already in lineup
      const notInLineup = !localLineup.some(lp => 
        lp.player_name === p.player_name && lp.team === p.team
      );

      // Has valid projection
      const hasProjection = (p.projected_points || p.yahoo_projection || 0) > 2;

      return posMatch && notInLineup && hasProjection;
    });
  };

  // Calculate available budget for swaps
  const getAvailableBudget = () => {
    const currentSalary = localLineup.reduce((sum, p) => sum + (p.salary || 0), 0);
    return 200 - currentSalary;
  };

  // Handle swap confirmation from SwapPanel
  const handleSwapConfirm = (newPlayer) => {
    if (!swapPanelPlayer) return;

    const newLineup = [...localLineup];
    const targetIndex = newLineup.findIndex(p => 
      p.player_name === swapPanelPlayer.player_name && 
      p.team === swapPanelPlayer.team
    );

    if (targetIndex >= 0) {
      newLineup[targetIndex] = newPlayer;
      setLocalLineup(newLineup);
      setSwapPanelPlayer(null);
      
      if (onLineupChange) {
        onLineupChange(newLineup, index);
      }
    }
  };

  const handleReset = () => {
    if (originalLineup) {
      setLocalLineup([...originalLineup]);
      setHasChanges(false);
      if (onReset) {
        onReset(index);
      }
    }
  };

  const getPositionLabel = (player, lineup) => {
    const pos = player.position;
    if (pos === 'QB' || pos === 'TE') return pos;
    if (isDefensePosition(pos)) return 'DST';
    
    const samePos = lineup.filter(p => p.position === pos);
    const idx = samePos.indexOf(player);
    
    if (pos === 'RB') {
      return idx === 0 ? 'RB1' : idx === 1 ? 'RB2' : 'FLEX';
    }
    if (pos === 'WR') {
      return idx === 0 ? 'WR1' : idx === 1 ? 'WR2' : idx === 2 ? 'WR3' : 'FLEX';
    }
    return pos;
  };

  // Recalculate stats for current lineup
  const currentStats = LineupOptimizer.calculateLineupStats(localLineup);

  // Group players by position for display
  const qb = localLineup.find(p => p.position === 'QB');
  const rbs = localLineup.filter(p => p.position === 'RB').sort((a, b) => b.floor_value - a.floor_value);
  const wrs = localLineup.filter(p => p.position === 'WR').sort((a, b) => b.floor_value - a.floor_value);
  const te = localLineup.find(p => p.position === 'TE');
  const flex = localLineup.find(p => {
    const pos = p.position;
    if (pos === 'RB' && rbs.length > 2) return rbs.indexOf(p) >= 2;
    if (pos === 'WR' && wrs.length > 3) return wrs.indexOf(p) >= 3;
    if (pos === 'TE' && te && p !== te) return true;
    return false;
  }) || (rbs.length > 2 ? rbs[2] : wrs.length > 3 ? wrs[3] : null);
  const dst = localLineup.find(p => isDefensePosition(p.position));

  // Helper to convert lineup player to lock format
  const playerToLockFormat = (player) => ({
    name: player.player_name,
    position: player.position,
    team: player.team,
    opponent: player.opponent,
    salary: player.salary,
    projected: player.projected_points || player.yahoo_projection || 0
  });

  // Check if we can lock a specific player from the lineup
  const canLockLineupPlayer = (player) => {
    if (!canLockPlayer) return true; // If no check provided, allow
    return canLockPlayer(playerToLockFormat(player));
  };

  // Simplified PlayerRow - uses new SwapPanel (click to swap, no hover)
  const PlayerRow = ({ player, label }) => {
    const [showInsight, setShowInsight] = React.useState(false);
    const isLocked = isPlayerLocked(player, lockedPlayers);
    const isSwapping = swapPanelPlayer?.player_name === player.player_name && 
                       swapPanelPlayer?.team === player.team;
    const tierBadge = getTierBadge(player.cash_tier || player.cashTier);
    const canLock = !isLocked && canLockLineupPlayer(player);
    
    // Get player's explanation from the explanation prop
    const playerExplanation = explanation?.find(e => 
      e.player === player.player_name && e.position === player.position
    );

    // Calculate values
    const projection = player.projected_points || player.yahoo_projection || 0;
    const salary = player.salary || 1;
    const cashScore = player.cash_score || 0;
    const oppRank = player.opp_rank_vs_pos ? parseFloat(player.opp_rank_vs_pos) : null;
    const position = player.position;
    
    // Determine matchup quality color (lower rank = better matchup)
    const getMatchupColor = (rank) => {
      if (rank === null) return 'text-gray-600';
      if (rank <= 10) return 'text-green-600';
      if (rank <= 20) return 'text-yellow-600';
      return 'text-red-600';
    };

    // Game environment indicators
    const gameTotal = player.game_total ? parseFloat(player.game_total) : null;
    const teamTotal = player.team_total ? parseFloat(player.team_total) : null;
    const spread = player.spread ? parseFloat(player.spread) : null;
    const isDefense = isDefensePosition(position);
    
    const getGameEnvironmentIndicators = () => {
      const indicators = [];
      
      // High scoring game - good for skill positions, bad for DST
      if (gameTotal && gameTotal > 48) {
        if (isDefense) {
          // High scoring games are bad for defenses
          indicators.push({
            text: `O/U ${gameTotal.toFixed(0)}`,
            color: 'bg-red-100 text-red-800 border-red-300',
            icon: '⚠️'
          });
        } else {
          // Good for QB, WR, TE, RB (more scoring opportunities)
          indicators.push({
            text: `O/U ${gameTotal.toFixed(0)}`,
            color: 'bg-orange-100 text-orange-800 border-orange-300',
            icon: '🔥'
          });
        }
      }
      
      // High team total - good for skill positions, bad for opposing DST
      if (teamTotal && teamTotal > 24) {
        if (isDefense) {
          // High team total means opponent scores more = bad for DST
          indicators.push({
            text: `Opp ${teamTotal.toFixed(0)}`,
            color: 'bg-red-100 text-red-800 border-red-300',
            icon: '⚠️'
          });
        } else {
          // Good for offensive players
          indicators.push({
            text: `Team ${teamTotal.toFixed(0)}`,
            color: 'bg-blue-100 text-blue-800 border-blue-300',
            icon: '📈'
          });
        }
      }
      
      // Favorite/Underdog - position-specific
      if (spread !== null) {
        if (spread < 0) {
          // Favorite - good for RBs (positive game script), neutral for others
          if (position === 'RB') {
            indicators.push({
              text: `Fav ${Math.abs(spread).toFixed(1)}`,
              color: 'bg-green-100 text-green-800 border-green-300',
              icon: '⭐'
            });
          }
        } else if (spread > 0) {
          // Underdog - good for QB/WR/TE (passing volume), bad for RB/DST
          if (position === 'QB' || position === 'WR' || position === 'TE') {
            indicators.push({
              text: `Dog +${spread.toFixed(1)}`,
              color: 'bg-purple-100 text-purple-800 border-purple-300',
              icon: '💪'
            });
          } else if (position === 'RB') {
            // Underdog can be bad for RBs (negative game script)
            indicators.push({
              text: `Dog +${spread.toFixed(1)}`,
              color: 'bg-yellow-100 text-yellow-800 border-yellow-300',
              icon: '⚠️'
            });
          } else if (isDefense) {
            // Underdog = likely losing = bad for DST
            indicators.push({
              text: `Dog +${spread.toFixed(1)}`,
              color: 'bg-red-100 text-red-800 border-red-300',
              icon: '⚠️'
            });
          }
        }
      }
      
      return indicators;
    };
    
    const gameIndicators = getGameEnvironmentIndicators();

    return (
      <div className="relative">
        <div 
          className={`flex justify-between items-center p-3 rounded-lg shadow-sm border-2 transition-all ${
            isLocked 
              ? 'bg-yellow-100 border-yellow-400' 
              : isSwapping
                ? 'bg-blue-100 border-blue-500'
                : position === 'QB' ? 'bg-blue-50 border-blue-200'
                : position === 'RB' ? 'bg-green-50 border-green-200'
                : position === 'WR' ? 'bg-yellow-50 border-yellow-200'
                : position === 'TE' ? 'bg-purple-50 border-purple-200'
                : isDefense ? 'bg-gray-100 border-gray-300'
                : 'bg-orange-50 border-orange-200'
          }`}
        >
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <div className="font-bold text-base text-gray-900">{player.player_name}</div>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${tierBadge.bg} ${tierBadge.text}`}>
                {tierBadge.label}
              </span>
              {/* Lock/Unlock toggle button */}
              {isLocked ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onUnlockPlayer) {
                      onUnlockPlayer(playerToLockFormat(player));
                    }
                  }}
                  className="text-yellow-600 text-sm hover:text-yellow-700 transition-colors cursor-pointer"
                  title="Click to unlock player"
                >
                  🔒
                </button>
              ) : (
                canLock && onLockPlayer && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onLockPlayer(playerToLockFormat(player));
                    }}
                    className="text-gray-400 text-sm hover:text-yellow-600 transition-colors cursor-pointer opacity-50 hover:opacity-100"
                    title="Click to lock player for re-optimization"
                  >
                    🔓
                  </button>
                )
              )}
              {playerExplanation && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowInsight(!showInsight);
                  }}
                  className={`text-sm cursor-pointer hover:scale-110 transition-transform ${showInsight ? 'text-blue-600' : 'text-gray-400 hover:text-gray-600'}`}
                  title="Why this player?"
                >
                  ℹ️
                </button>
              )}
            </div>
            <div className="text-xs text-gray-700 font-medium">
              {player.team} vs {player.opponent} • {label}
              {oppRank !== null && (
                <span className={`ml-2 font-semibold ${getMatchupColor(oppRank)}`}>
                  Matchup: #{oppRank}
                </span>
              )}
            </div>
            {gameIndicators.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {gameIndicators.map((indicator, idx) => (
                  <span
                    key={idx}
                    className={`text-xs px-1.5 py-0.5 rounded border ${indicator.color} font-semibold`}
                    title={indicator.text}
                  >
                    {indicator.icon} {indicator.text}
                  </span>
                ))}
              </div>
            )}
          </div>
          <div className="text-right ml-4">
            <div className="font-bold text-base text-gray-900">${salary.toFixed(0)}</div>
            <div className="text-xs text-gray-700 font-semibold">{projection.toFixed(1)} pts</div>
            <div className="text-xs text-purple-700 font-semibold">Cash: {cashScore.toFixed(0)}</div>
          </div>
          {!isLocked && (
            <button 
              className={`ml-3 px-3 py-1.5 text-xs font-bold rounded transition-colors ${
                isSwapping 
                  ? 'bg-red-500 text-white hover:bg-red-600' 
                  : 'bg-blue-600 text-white hover:bg-blue-700'
              }`}
              onClick={(e) => {
                e.stopPropagation();
                if (isSwapping) {
                  setSwapPanelPlayer(null);
                } else {
                  setSwapPanelPlayer(player);
                }
              }}
            >
              {isSwapping ? 'Cancel' : 'Swap'}
            </button>
          )}
        </div>

        {/* Selection Insight Tooltip */}
        <SelectionInsightTooltip
          player={player}
          explanation={playerExplanation}
          isVisible={showInsight && !isSwapping}
        />

        {/* SwapPanel - shows below this player when active */}
        {isSwapping && (
          <SwapPanel
            currentPlayer={player}
            alternatives={getSwapAlternatives(player)}
            availableBudget={getAvailableBudget()}
            onSwap={handleSwapConfirm}
            onClose={() => setSwapPanelPlayer(null)}
            sortMode={swapSortMode}
            onSortChange={setSwapSortMode}
          />
        )}
      </div>
    );
  };

  // Check if any locked players are in the current lineup
  const hasLockedInLineup = lockedPlayers.some(locked => 
    localLineup.some(p => 
      p.player_name === locked.name && 
      p.team === locked.team && 
      p.position === locked.position
    )
  );

  return (
    <div className="bg-white border-4 border-gray-400 rounded-lg p-5 shadow-lg">
      {/* Re-optimize Banner - shows when there are locked players */}
      {lockedPlayers.length > 0 && onReoptimize && (
        <div className="mb-4 p-3 bg-yellow-50 border-2 border-yellow-400 rounded-lg flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-yellow-600 text-lg">🔒</span>
            <span className="text-sm font-medium text-yellow-800">
              {lockedPlayers.length} player{lockedPlayers.length !== 1 ? 's' : ''} locked
              {!hasLockedInLineup && ' (not in current lineup)'}
            </span>
          </div>
          <button
            onClick={onReoptimize}
            disabled={isOptimizing}
            className={`px-4 py-2 rounded-lg font-semibold text-sm transition-colors ${
              isOptimizing
                ? 'bg-gray-400 text-gray-600 cursor-not-allowed'
                : 'bg-yellow-600 text-white hover:bg-yellow-700'
            }`}
          >
            {isOptimizing ? 'Optimizing...' : '🔄 Re-optimize with Locks'}
          </button>
        </div>
      )}

      <div className="flex justify-between items-center mb-4 pb-3 border-b-2 border-gray-300">
        <div>
          <h3 className="font-bold text-xl text-gray-900">
            Lineup {index + 1}: {strategy}
          </h3>
          {hasChanges && (
            <span className="text-xs text-orange-600 font-semibold">(Modified)</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {hasChanges && onReset && (
            <button
              onClick={handleReset}
              className="px-3 py-1 text-xs bg-gray-500 text-white rounded hover:bg-gray-600"
              title="Reset to original lineup"
            >
              Reset
            </button>
          )}
          <div className="text-base font-bold text-gray-800 bg-gray-100 px-3 py-1 rounded">
            ${currentStats.totalSalary.toFixed(1)} / $200
          </div>
        </div>
      </div>

      {/* Stats Summary */}
      <div className="grid grid-cols-4 gap-3 mb-4 p-3 bg-gray-100 border-2 border-gray-300 rounded-lg">
        <div className="text-center">
          <div className="text-xs font-semibold text-gray-700 mb-1">Projected</div>
          <div className="font-bold text-lg text-blue-700">{currentStats.totalProjected.toFixed(1)}</div>
        </div>
        <div className="text-center">
          <div className="text-xs font-semibold text-gray-700 mb-1">Floor</div>
          <div className="font-bold text-lg text-green-700">{currentStats.totalFloor.toFixed(1)}</div>
        </div>
        <div className="text-center">
          <div className="text-xs font-semibold text-gray-700 mb-1">Cash Score</div>
          <div className="font-bold text-lg text-purple-700">{currentStats.avgCashScore.toFixed(0)}</div>
        </div>
        <div className="text-center">
          <div className="text-xs font-semibold text-gray-700 mb-1">Remaining</div>
          <div className={`font-bold text-lg ${currentStats.salaryRemaining < 0 ? 'text-red-700' : 'text-orange-700'}`}>
            ${currentStats.salaryRemaining.toFixed(1)}
          </div>
        </div>
      </div>

      {/* Lineup Players */}
      <div className="space-y-2">
        {qb && <PlayerRow player={qb} label="QB" />}
        {rbs.slice(0, 2).map((rb, idx) => (
          <PlayerRow key={`rb-${idx}`} player={rb} label={`RB${idx + 1}`} />
        ))}
        {wrs.slice(0, 3).map((wr, idx) => (
          <PlayerRow key={`wr-${idx}`} player={wr} label={`WR${idx + 1}`} />
        ))}
        {te && <PlayerRow player={te} label="TE" />}
        {flex && <PlayerRow player={flex} label={`FLEX (${flex.position})`} />}
        {dst && <PlayerRow player={dst} label="DST" />}
      </div>
    </div>
  );
};

export const LineupOptimizerPanel = ({ processedData, onOptimize }) => {
  const [lineups, setLineups] = React.useState([]);
  const [originalLineups, setOriginalLineups] = React.useState([]);
  const [isOptimizing, setIsOptimizing] = React.useState(false);
  const [showTopPlays, setShowTopPlays] = React.useState(true); // Show by default
  const [lockedPlayers, setLockedPlayers] = React.useState([]);
  const [lineupWarnings, setLineupWarnings] = React.useState([]);
  const [lineupFragility, setLineupFragility] = React.useState(null);

  // Position limits: max 1 QB, 3 RBs, 3 WRs, 2 TEs, 1 DEF/DST
  const POSITION_LIMITS = {
    QB: 1,
    RB: 3,
    WR: 3,
    TE: 2,
    DEF: 1,
    DST: 1,
    'D/ST': 1
  };

  // Helper to normalize defense positions (DEF, DST, D/ST all count as one)
  const isDefensePosition = (position) => {
    return position === 'DEF' || position === 'DST' || position === 'D/ST';
  };

  const getLockedCountByPosition = (position) => {
    // For defense positions, count all DEF/DST/D/ST together
    if (isDefensePosition(position)) {
      return lockedPlayers.filter(p => 
        p.position === 'DEF' || p.position === 'DST' || p.position === 'D/ST'
      ).length;
    }
    return lockedPlayers.filter(p => p.position === position).length;
  };

  const canLockPlayer = (rec) => {
    // For defense positions, check if any defense is already locked
    if (isDefensePosition(rec.position)) {
      const defenseCount = getLockedCountByPosition('DEF'); // Use any defense position
      return defenseCount < 1; // Max 1 defense
    }
    
    const currentCount = getLockedCountByPosition(rec.position);
    const limit = POSITION_LIMITS[rec.position] || 0;
    return currentCount < limit;
  };

  const handleOptimize = async () => {
    if (!processedData || processedData.length === 0) {
      console.warn('No processed data available for optimization');
      return;
    }

    setIsOptimizing(true);
    setLineupWarnings([]);
    setLineupFragility(null);
    console.log('\n===== OPTIMIZING LINEUPS =====');
    console.log('Using ILP optimizer');
    if (lockedPlayers.length > 0) {
      console.log(`🔒 Generating lineups with ${lockedPlayers.length} locked player(s):`);
      lockedPlayers.forEach(p => {
        console.log(`  - ${p.name} (${p.position}, ${p.team})`);
      });
    }
    
    try {
      // Use ILP-based optimizer
      const optimized = await LineupOptimizer.generateLineupsV2(
        processedData, 
        1, 
        LineupOptimizer.DEFAULT_CONSTRAINTS, 
        lockedPlayers
      );
      
      // Extract warnings and fragility from results
      if (optimized.length > 0 && optimized[0].warnings) {
        setLineupWarnings(optimized[0].warnings);
      }
      if (optimized.length > 0 && optimized[0].fragility) {
        setLineupFragility(optimized[0].fragility);
      }
      
      console.log(`Generated ${optimized.length} lineups`);
      optimized.forEach((opt, idx) => {
        console.log(`\n${opt.strategy} Lineup:`);
        console.log(`  Projected: ${(opt.stats?.totalProjected || opt.stats?.totalProjection || 0).toFixed(1)}`);
        console.log(`  Floor: ${(opt.stats?.totalFloor || 0).toFixed(1)}`);
        console.log(`  Salary: $${(opt.stats?.totalSalary || 0).toFixed(1)}`);
      });
      
      // Store both current and original lineups
      setLineups(optimized);
      setOriginalLineups(optimized.map(opt => ({ ...opt, lineup: [...opt.lineup] })));
      if (onOptimize) onOptimize(optimized);
    } catch (err) {
      console.error('Error optimizing lineups:', err);
    } finally {
      setIsOptimizing(false);
    }
  };

  const handleLineupChange = (newLineup, lineupIndex) => {
    const updatedLineups = [...lineups];
    const newStats = LineupOptimizer.calculateLineupStats(newLineup);
    updatedLineups[lineupIndex] = {
      ...updatedLineups[lineupIndex],
      lineup: newLineup,
      stats: newStats
    };
    setLineups(updatedLineups);
  };

  const handleResetLineup = (lineupIndex) => {
    if (originalLineups[lineupIndex]) {
      const updatedLineups = [...lineups];
      updatedLineups[lineupIndex] = { ...originalLineups[lineupIndex] };
      setLineups(updatedLineups);
    }
  };

  const handleLockPlayer = (rec) => {
    if (!canLockPlayer(rec)) {
      console.warn(`Cannot lock ${rec.name}: Position limit reached for ${rec.position}`);
      return;
    }

    // Check if player is already locked
    const isAlreadyLocked = lockedPlayers.some(p => 
      p.name === rec.name && 
      p.position === rec.position && 
      p.team === rec.team
    );

    if (isAlreadyLocked) {
      console.warn(`Player ${rec.name} is already locked`);
      return;
    }

    // Store the full recommendation data for better matching
    const newLockedPlayer = {
      name: rec.name,
      position: rec.position,
      team: rec.team,
      // Store additional fields for debugging and matching
      opponent: rec.opponent,
      salary: rec.salary,
      projected: rec.projected
    };

    setLockedPlayers([...lockedPlayers, newLockedPlayer]);
    console.log(`🔒 Locked player: ${rec.name} (${rec.position}, ${rec.team}, $${rec.salary})`);
    // Don't clear lineups - let user make multiple changes before re-optimizing
  };

  const handleUnlockPlayer = (playerToUnlock) => {
    setLockedPlayers(lockedPlayers.filter(p => 
      !(p.name === playerToUnlock.name && 
        p.position === playerToUnlock.position &&
        p.team === playerToUnlock.team)
    ));
    // Don't clear lineups - let user make multiple changes before re-optimizing
  };

  const handleToggleTopPlays = () => {
    setShowTopPlays(!showTopPlays);
  };

  if (!processedData) {
    return null;
  }

  return (
    <div className="bg-white border-4 border-blue-500 rounded-lg p-6 shadow-md mb-6">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-2xl font-bold text-gray-900">Lineup Optimizer</h2>
        <div className="flex items-center gap-3">
          <button
            onClick={handleToggleTopPlays}
            className={`px-4 py-2 rounded-lg font-semibold transition-colors ${
              showTopPlays 
                ? 'bg-emerald-600 text-white hover:bg-emerald-700' 
                : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
            }`}
          >
            {showTopPlays ? '📊 Hide Analysis' : '📊 Show Analysis'}
          </button>
          <button
            onClick={handleOptimize}
            disabled={isOptimizing}
            className={`px-6 py-3 rounded-lg font-semibold ${
              isOptimizing
                ? 'bg-gray-400 text-gray-600 cursor-not-allowed'
                : lockedPlayers.length > 0
                  ? 'bg-yellow-600 text-white hover:bg-yellow-700'
                  : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {isOptimizing 
              ? 'Optimizing...' 
              : lockedPlayers.length > 0 
                ? `🔒 Re-optimize (${lockedPlayers.length} locked)` 
                : 'Generate Lineups'}
          </button>
        </div>
      </div>

      {/* Top Plays Panel - New unified view */}
      {showTopPlays && (
        <TopPlaysPanel
          processedData={processedData}
          lockedPlayers={lockedPlayers}
          onLockPlayer={handleLockPlayer}
          canLockPlayer={canLockPlayer}
          positionLimits={POSITION_LIMITS}
        />
      )}

      {/* Locked Players Display */}
      {lockedPlayers.length > 0 && (
        <div className="mb-4 p-4 bg-yellow-50 border-2 border-yellow-400 rounded-lg">
          <div className="flex justify-between items-center mb-3">
            <div>
              <span className="font-semibold text-gray-900">🔒 Locked Players ({lockedPlayers.length}): </span>
            </div>
            <button
              onClick={() => {
                setLockedPlayers([]);
                setLineups([]);
                setOriginalLineups([]);
              }}
              className="px-4 py-2 rounded-lg font-semibold bg-red-600 text-white hover:bg-red-700 text-sm"
            >
              Clear All
            </button>
          </div>
          <div className="space-y-2">
            {lockedPlayers.map((player, idx) => {
              const positionCount = getLockedCountByPosition(player.position);
              const positionLimit = POSITION_LIMITS[player.position] || 0;
              return (
                <div key={idx} className="flex justify-between items-center p-2 bg-white border border-yellow-300 rounded">
                  <div>
                    <span className="font-bold text-gray-900">{player.name}</span>
                    <span className="text-gray-700 ml-2">({player.position}, {player.team})</span>
                    <span className="text-xs text-gray-600 ml-2">
                      • ${player.salary} • {player.projected.toFixed(1)} pts
                    </span>
                  </div>
                  <button
                    onClick={() => handleUnlockPlayer(player)}
                    className="px-3 py-1 rounded text-xs font-semibold bg-red-500 text-white hover:bg-red-600"
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
          <p className="text-sm text-gray-600 mt-3">
            💡 Make your swaps and locks, then click "Re-optimize with Locks" on any lineup card to build around these players
          </p>
        </div>
      )}


      {/* Warnings and Fragility Display */}
      {(lineupWarnings.length > 0 || lineupFragility) && (
        <div className="mb-4 p-4 bg-amber-50 border-2 border-amber-400 rounded-lg">
          <h4 className="font-bold text-amber-900 mb-2 flex items-center gap-2">
            <span className="text-xl">⚠️</span> Lineup Warnings
          </h4>
          {lineupFragility && (
            <div className="mb-3 p-3 bg-white rounded border border-amber-200">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-gray-700">Fragility Score:</span>
                <span className={`font-bold ${
                  lineupFragility.rating === 'Solid' ? 'text-green-600' :
                  lineupFragility.rating === 'Moderate' ? 'text-yellow-600' :
                  lineupFragility.rating === 'Elevated' ? 'text-orange-600' : 'text-red-600'
                }`}>
                  {lineupFragility.score}/100 ({lineupFragility.rating})
                </span>
              </div>
              {lineupFragility.factors && lineupFragility.factors.length > 0 && (
                <div className="mt-2 text-sm text-gray-600">
                  <div className="font-medium mb-1">Contributing factors:</div>
                  <ul className="list-disc list-inside">
                    {lineupFragility.factors.map((factor, idx) => (
                      <li key={idx}>{factor.factor}: {factor.players.join(', ')}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {lineupWarnings.length > 0 && (
            <ul className="space-y-1 text-sm text-amber-800">
              {lineupWarnings.map((warning, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-amber-600">•</span>
                  <span>{warning.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {lineups.length > 0 && (
        <div className="space-y-4">
          <div className="text-sm text-gray-600 mb-2">
            Generated {lineups.length} optimized lineup{lineups.length !== 1 ? 's' : ''} using ILP optimizer. 
            Use "Swap" to manually adjust players. Click 🔓 to lock players you want to keep, 
            then click "Re-optimize with Locks" to build a new optimal lineup around them.
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            {lineups.map((opt, idx) => (
              <LineupCard
                key={idx}
                lineup={opt.lineup}
                stats={opt.stats}
                strategy={opt.strategy}
                index={idx}
                lockedPlayers={lockedPlayers}
                processedData={processedData}
                onLineupChange={handleLineupChange}
                originalLineup={originalLineups[idx]?.lineup}
                onReset={handleResetLineup}
                explanation={opt.explanation}
                onLockPlayer={handleLockPlayer}
                onUnlockPlayer={handleUnlockPlayer}
                canLockPlayer={canLockPlayer}
                onReoptimize={handleOptimize}
                isOptimizing={isOptimizing}
              />
            ))}
          </div>
        </div>
      )}

      {lineups.length === 0 && !isOptimizing && (
        <p className="text-gray-600 text-center py-8">
          Click "Generate Lineups" to create optimized cash game lineups
        </p>
      )}
    </div>
  );
};
