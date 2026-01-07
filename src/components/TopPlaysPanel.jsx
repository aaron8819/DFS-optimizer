/**
 * TopPlaysPanel - Comprehensive player analysis display
 * 
 * Features:
 * - Slate Overview with insights
 * - Tabbed views (Top Plays, Value, Safe, Game Stacks)
 * - Redesigned player cards with prominent grade badges
 */
import React from 'react';
import { SlateAnalysis } from '../utils/SlateAnalysis';

const isDefensePosition = (position) => {
  return position === 'DEF' || position === 'DST' || position === 'D/ST';
};

// Tier configuration for cash game viability
const TIER_CONFIG = {
  'LOCK': { 
    label: 'LOCK', 
    emoji: '🔒',
    bgClass: 'bg-emerald-600', 
    textClass: 'text-emerald-700',
    pillBg: 'bg-emerald-100',
    borderClass: 'border-emerald-500',
  },
  'CORE': { 
    label: 'CORE', 
    emoji: '⭐',
    bgClass: 'bg-blue-600', 
    textClass: 'text-blue-700',
    pillBg: 'bg-blue-100',
    borderClass: 'border-blue-500',
  },
  'FRINGE': { 
    label: 'FRINGE', 
    emoji: '⚡',
    bgClass: 'bg-amber-500', 
    textClass: 'text-amber-700',
    pillBg: 'bg-amber-100',
    borderClass: 'border-amber-400',
  },
  'FADE': { 
    label: 'FADE', 
    emoji: '⚠️',
    bgClass: 'bg-slate-400', 
    textClass: 'text-slate-600',
    pillBg: 'bg-slate-100',
    borderClass: 'border-slate-300',
  }
};

// Tier badge component
const TierBadge = ({ tier }) => {
  const tierConfig = TIER_CONFIG[tier] || TIER_CONFIG['FADE'];
  return (
    <span className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded ${tierConfig.pillBg} ${tierConfig.textClass} uppercase tracking-wide`}>
      <span>{tierConfig.emoji}</span>
      <span>{tierConfig.label}</span>
    </span>
  );
};

// Grade badge component
const GradeBadge = ({ grade, size = 'normal' }) => {
  const config = SlateAnalysis.GRADE_CONFIG[grade] || SlateAnalysis.GRADE_CONFIG['C'];
  const sizeClasses = {
    small: 'w-8 h-8 text-sm',
    normal: 'w-12 h-12 text-lg',
    large: 'w-14 h-14 text-xl'
  };
  
  return (
    <div className={`${sizeClasses[size]} rounded-lg ${config.bgClass} text-white font-black flex items-center justify-center shadow-md`}>
      {grade}
    </div>
  );
};

// Compact player card for tab views
const PlayerCard = ({ player, isLocked, canLock, onLock, showPosition = false }) => {
  const config = player.gradeConfig || SlateAnalysis.GRADE_CONFIG['B'];
  
  return (
    <div 
      className={`bg-white rounded-lg border-2 transition-all duration-200 ${
        isLocked 
          ? 'border-amber-400 bg-amber-50 shadow-md' 
          : canLock
          ? `${config.borderClass} hover:shadow-lg cursor-pointer hover:scale-[1.02]`
          : 'border-gray-200 bg-gray-50 opacity-50 cursor-not-allowed'
      }`}
      onClick={() => !isLocked && canLock && onLock(player)}
    >
      {/* Header with Grade Badge */}
      <div className="flex items-stretch">
        {/* Grade Badge - Left side */}
        <div className={`${config.bgClass} px-3 py-3 flex items-center justify-center rounded-l-lg`}>
          <div className="text-white font-black text-xl leading-none">
            {player.grade}
          </div>
        </div>
        
        {/* Player Info - Right side */}
        <div className="flex-1 p-3">
          <div className="flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                {showPosition && (
                  <span className="text-xs font-bold text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                    {isDefensePosition(player.position) ? 'DEF' : player.position}
                  </span>
                )}
                <span className="font-bold text-gray-900 truncate">
                  {player.name}
                </span>
                {isLocked && <span className="text-amber-500">🔒</span>}
              </div>
              <div className="text-xs text-gray-600 mt-0.5">
                {player.team} vs {player.opponent}
                {player.oppRank && (
                  <span className={`ml-2 font-semibold ${
                    player.oppRank <= 10 ? 'text-emerald-600' :
                    player.oppRank <= 20 ? 'text-amber-600' : 'text-red-500'
                  }`}>
                    #{Math.round(player.oppRank)}
                  </span>
                )}
              </div>
            </div>
            <div className="text-right flex-shrink-0 ml-2">
              <div className="text-lg font-bold text-gray-900">${player.salary}</div>
              <div className="text-xs text-gray-500">{player.projected?.toFixed(1)} pts</div>
            </div>
          </div>
          
          {/* Key metrics row */}
          <div className="flex items-center gap-3 mt-2 pt-2 border-t border-gray-100">
            {/* Tier Badge */}
            {player.tier && <TierBadge tier={player.tier} />}
            <div className="flex items-center gap-1">
              <span className="text-xs text-gray-500">Floor:</span>
              <span className="text-xs font-semibold text-blue-600">
                {player.floorPoints?.toFixed(1)}
              </span>
            </div>
            {player.gameTotal && (
              <div className="flex items-center gap-1">
                <span className="text-xs text-gray-500">O/U:</span>
                <span className={`text-xs font-semibold ${
                  parseFloat(player.gameTotal) >= 48 ? 'text-orange-600' : 'text-gray-600'
                }`}>
                  {parseFloat(player.gameTotal).toFixed(0)}
                </span>
              </div>
            )}
          </div>
          
          {/* Reasons */}
          {player.reasons && player.reasons.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-2">
              {player.reasons.map((reason, idx) => (
                <span 
                  key={idx}
                  className={`text-xs px-2 py-0.5 rounded-full ${config.bgClass} bg-opacity-10 ${config.textClass} font-medium`}
                >
                  {reason}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Slate Overview Component
const SlateOverview = ({ overview }) => {
  if (!overview) return null;
  
  return (
    <div className="mb-6 p-4 bg-gradient-to-br from-slate-800 to-slate-900 rounded-xl text-white shadow-xl">
      <h3 className="text-lg font-bold mb-4 flex items-center gap-2 text-white">
        <span className="text-2xl">📊</span>
        Slate Overview
      </h3>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Top Games */}
        <div className="bg-white/10 rounded-lg p-3 backdrop-blur">
          <div className="text-xs text-slate-300 uppercase tracking-wide mb-2 flex items-center gap-1">
            <span>🔥</span> Best Games
          </div>
          <div className="space-y-1">
            {overview.topGames.slice(0, 3).map((game, idx) => (
              <div key={idx} className="text-sm">
                <span className="font-semibold">{game.team1} vs {game.team2}</span>
                <span className="text-orange-400 ml-2 font-bold">{game.gameTotal.toFixed(0)}</span>
              </div>
            ))}
          </div>
        </div>
        
        {/* Best Matchups */}
        <div className="bg-white/10 rounded-lg p-3 backdrop-blur">
          <div className="text-xs text-slate-300 uppercase tracking-wide mb-2 flex items-center gap-1">
            <span>🎯</span> Smash Spots
          </div>
          <div className="space-y-1">
            {Object.entries(overview.bestMatchups).slice(0, 4).map(([pos, data]) => (
              <div key={pos} className="text-sm flex justify-between">
                <span>{pos}s vs <span className="font-semibold">{data.team}</span></span>
                <span className="text-emerald-400 font-bold">#{Math.round(data.rank)}</span>
              </div>
            ))}
          </div>
        </div>
        
        {/* Value Tiers */}
        <div className="bg-white/10 rounded-lg p-3 backdrop-blur">
          <div className="text-xs text-slate-300 uppercase tracking-wide mb-2 flex items-center gap-1">
            <span>💎</span> Value Positions
          </div>
          <div className="space-y-1">
            {overview.valueTier.map((tier, idx) => (
              <div key={idx} className="text-sm">
                <span className="font-semibold">{tier.position}</span>
                <span className="text-purple-400 ml-2">
                  {Math.round(tier.elitePct * 100)}% elite
                </span>
              </div>
            ))}
            {overview.valueTier.length === 0 && (
              <div className="text-sm text-slate-400">Even distribution</div>
            )}
          </div>
        </div>
        
        {/* Today's Locks */}
        <div className="bg-white/10 rounded-lg p-3 backdrop-blur">
          <div className="text-xs text-slate-300 uppercase tracking-wide mb-2 flex items-center gap-1">
            <span>🔒</span> Today's Locks
          </div>
          <div className="space-y-1">
            {overview.todaysLocks.map((player, idx) => (
              <div key={idx} className="text-sm flex items-center gap-2">
                <span className="bg-emerald-500 text-white text-xs font-bold px-1.5 py-0.5 rounded">
                  {player.position}
                </span>
                <span className="font-semibold truncate">{player.name}</span>
              </div>
            ))}
            {overview.todaysLocks.length === 0 && (
              <div className="text-sm text-slate-400">No clear locks today</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// Position group for Top Plays view
const PositionGroup = ({ position, players, lockedPlayers, onLock, canLockPlayer }) => {
  if (!players || players.length === 0) return null;
  
  const positionColors = {
    QB: 'from-blue-500 to-blue-600',
    RB: 'from-emerald-500 to-emerald-600',
    WR: 'from-amber-500 to-amber-600',
    TE: 'from-purple-500 to-purple-600',
    DST: 'from-slate-500 to-slate-600'
  };
  
  const displayPos = position === 'DST' ? 'DEF' : position;
  
  return (
    <div className="bg-white rounded-xl shadow-md overflow-hidden">
      <div className={`bg-gradient-to-r ${positionColors[position] || 'from-gray-500 to-gray-600'} px-4 py-2`}>
        <h4 className="text-white font-bold text-lg">{displayPos}</h4>
      </div>
      <div className="p-3 space-y-2">
        {players.map((player, idx) => {
          const isLocked = lockedPlayers.some(p => 
            p.name === player.name && 
            p.position === player.position &&
            p.team === player.team
          );
          const canLock = canLockPlayer(player);
          
          return (
            <PlayerCard 
              key={idx}
              player={player}
              isLocked={isLocked}
              canLock={canLock}
              onLock={onLock}
            />
          );
        })}
      </div>
    </div>
  );
};

// Game Stack Card for Game Stacks view
const GameStackCard = ({ game, lockedPlayers, onLock, canLockPlayer }) => {
  return (
    <div className="bg-white rounded-xl shadow-md overflow-hidden">
      <div className="bg-gradient-to-r from-orange-500 to-red-500 px-4 py-3">
        <div className="flex items-center justify-between">
          <h4 className="text-white font-bold text-lg">{game.team1} vs {game.team2}</h4>
          <div className="bg-white/20 rounded-lg px-3 py-1">
            <span className="text-white font-bold">O/U {game.gameTotal.toFixed(0)}</span>
          </div>
        </div>
      </div>
      <div className="p-3 space-y-2">
        {game.players.map((player, idx) => {
          const isLocked = lockedPlayers.some(p => 
            p.name === player.name && 
            p.position === player.position &&
            p.team === player.team
          );
          const canLock = canLockPlayer(player);
          
          return (
            <PlayerCard 
              key={idx}
              player={player}
              isLocked={isLocked}
              canLock={canLock}
              onLock={onLock}
              showPosition={true}
            />
          );
        })}
      </div>
    </div>
  );
};

// Tab button component
const TabButton = ({ active, onClick, children, icon }) => (
  <button
    onClick={onClick}
    className={`px-4 py-2.5 rounded-lg font-semibold text-sm transition-all duration-200 flex items-center gap-2 ${
      active
        ? 'bg-blue-600 text-white shadow-md'
        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
    }`}
  >
    <span>{icon}</span>
    {children}
  </button>
);

// Main TopPlaysPanel component
export const TopPlaysPanel = ({ 
  processedData, 
  lockedPlayers = [], 
  onLockPlayer,
  canLockPlayer,
  positionLimits = {}
}) => {
  const [activeTab, setActiveTab] = React.useState('topPlays');
  const [slateOverview, setSlateOverview] = React.useState(null);
  const [playerData, setPlayerData] = React.useState(null);
  const [gameStacks, setGameStacks] = React.useState([]);
  
  // Load data when tab changes or processedData changes
  React.useEffect(() => {
    if (!processedData || processedData.length === 0) return;
    
    // Always load slate overview
    const overview = SlateAnalysis.getSlateOverview(processedData);
    setSlateOverview(overview);
    
    // Load data based on active tab
    if (activeTab === 'gameStacks') {
      const stacks = SlateAnalysis.getPlayersByGame(processedData);
      setGameStacks(stacks);
    } else {
      const data = SlateAnalysis.getPlayersByView(processedData, activeTab);
      setPlayerData(data);
    }
  }, [processedData, activeTab]);
  
  const handleLock = (player) => {
    if (onLockPlayer) {
      onLockPlayer({
        name: player.name,
        position: player.position,
        team: player.team,
        opponent: player.opponent,
        salary: player.salary,
        projected: player.projected
      });
    }
  };
  
  const checkCanLock = (player) => {
    if (canLockPlayer) {
      return canLockPlayer(player);
    }
    // Default implementation
    const normalizedPos = isDefensePosition(player.position) ? 'DEF' : player.position;
    const limit = positionLimits[normalizedPos] || positionLimits[player.position] || 1;
    const currentCount = lockedPlayers.filter(p => {
      if (isDefensePosition(player.position)) {
        return isDefensePosition(p.position);
      }
      return p.position === player.position;
    }).length;
    return currentCount < limit;
  };
  
  if (!processedData || processedData.length === 0) {
    return (
      <div className="p-8 text-center text-gray-500">
        No player data available. Upload files to see analysis.
      </div>
    );
  }
  
  return (
    <div className="space-y-4">
      {/* Slate Overview */}
      <SlateOverview overview={slateOverview} />
      
      {/* Tab Navigation */}
      <div className="flex flex-wrap gap-2 mb-4">
        <TabButton 
          active={activeTab === 'topPlays'} 
          onClick={() => setActiveTab('topPlays')}
          icon="🏆"
        >
          Top Plays
        </TabButton>
        <TabButton 
          active={activeTab === 'value'} 
          onClick={() => setActiveTab('value')}
          icon="💰"
        >
          Best Value
        </TabButton>
        <TabButton 
          active={activeTab === 'safe'} 
          onClick={() => setActiveTab('safe')}
          icon="🛡️"
        >
          Safest Plays
        </TabButton>
        <TabButton 
          active={activeTab === 'gameStacks'} 
          onClick={() => setActiveTab('gameStacks')}
          icon="🎯"
        >
          Game Stacks
        </TabButton>
      </div>
      
      {/* Tab description */}
      <p className="text-sm text-gray-600 mb-4">
        {activeTab === 'topPlays' && 'Players ranked by overall Cash Grade (floor safety + game environment + matchup). Click to lock.'}
        {activeTab === 'value' && 'Players ranked by value (projection per dollar). Great for finding underpriced gems.'}
        {activeTab === 'safe' && 'Players ranked by floor value (floor points per dollar). Safest options for cash games.'}
        {activeTab === 'gameStacks' && 'Players grouped by game environment. Target high O/U games for upside.'}
      </p>
      
      {/* Tab Content */}
      {activeTab === 'gameStacks' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {gameStacks.slice(0, 6).map((game, idx) => (
            <GameStackCard 
              key={idx}
              game={game}
              lockedPlayers={lockedPlayers}
              onLock={handleLock}
              canLockPlayer={checkCanLock}
            />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {playerData && ['QB', 'RB', 'WR', 'TE', 'DST'].map(pos => (
            <PositionGroup 
              key={pos}
              position={pos}
              players={playerData.byPosition[pos]}
              lockedPlayers={lockedPlayers}
              onLock={handleLock}
              canLockPlayer={checkCanLock}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default TopPlaysPanel;

