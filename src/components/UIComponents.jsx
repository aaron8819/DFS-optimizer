import React from 'react';

export const UploadCard = ({ title, step, color, onUpload, data, count, accept = ".csv,.xlsx,.xls", multiple = false, helpUrl }) => {
  const colorClasses = {
    purple: { border: 'border-purple-500', bg: 'bg-purple-100', btn: 'bg-purple-600 hover:bg-purple-700', text: 'text-purple-900' },
    blue: { border: 'border-blue-500', bg: 'bg-blue-100', btn: 'bg-blue-600 hover:bg-blue-700', text: 'text-blue-900' },
    indigo: { border: 'border-indigo-500', bg: 'bg-indigo-100', btn: 'bg-indigo-600 hover:bg-indigo-700', text: 'text-indigo-900' },
    yellow: { border: 'border-yellow-500', bg: 'bg-yellow-100', btn: 'bg-yellow-600 hover:bg-yellow-700', text: 'text-yellow-900' },
    amber: { border: 'border-amber-500', bg: 'bg-amber-100', btn: 'bg-amber-600 hover:bg-amber-700', text: 'text-amber-900' },
    pink: { border: 'border-pink-500', bg: 'bg-pink-100', btn: 'bg-pink-600 hover:bg-pink-700', text: 'text-pink-900' }
  };
  const c = colorClasses[color] || colorClasses.blue;
  
  return (
    <div className={`border-4 ${c.border} rounded-lg p-4 ${c.bg} shadow-md hover:shadow-lg transition-shadow`}>
      <h3 className={`font-bold text-center mb-3 text-base ${c.text}`}>
        {title}
        {helpUrl && (
          <a href={helpUrl} target="_blank" rel="noopener noreferrer" className="ml-2 text-sm text-blue-700 hover:underline font-normal">ℹ️</a>
        )}
      </h3>
      <label className={`block px-4 py-3 ${c.btn} text-white text-sm font-semibold text-center rounded cursor-pointer shadow-sm hover:shadow-md transition-all`}>
        {step}
        <input type="file" accept={accept} onChange={onUpload} multiple={multiple} className="hidden" />
      </label>
      {data && <p className="text-sm font-semibold text-green-700 text-center mt-2">✓ {count}</p>}
    </div>
  );
};

export const VegasCard = ({ onTogglePaste, vegasData, helpUrl }) => (
  <div className="border-4 border-orange-500 rounded-lg p-4 bg-orange-100 shadow-md hover:shadow-lg transition-shadow">
    <h3 className="font-bold text-center mb-3 text-base text-orange-900">
      Step 4: Vegas
      {helpUrl && <a href={helpUrl} target="_blank" rel="noopener noreferrer" className="ml-2 text-sm text-blue-700 hover:underline font-normal">ℹ️</a>}
    </h3>
    <button onClick={onTogglePaste} className="block w-full px-4 py-3 bg-orange-600 text-white text-sm font-semibold text-center rounded hover:bg-orange-700 shadow-sm hover:shadow-md transition-all">
      Paste Table
    </button>
    {vegasData && <p className="text-sm font-semibold text-green-700 text-center mt-2">✓ {Object.keys(vegasData).length}</p>}
  </div>
);

export const DownloadCard = ({ onDownload, processedData, matchRate }) => (
  <div className="border-4 border-green-500 rounded-lg p-4 bg-green-100 shadow-md hover:shadow-lg transition-shadow">
    <h3 className="font-bold text-center mb-3 text-base text-green-900">Step 5: Download</h3>
    <button onClick={onDownload} disabled={!processedData}
      className={`block w-full px-4 py-3 text-sm font-semibold text-center rounded transition-all ${
        processedData 
          ? 'bg-green-600 text-white hover:bg-green-700 shadow-sm hover:shadow-md' 
          : 'bg-gray-400 text-gray-600 cursor-not-allowed'
      }`}>
      Download
    </button>
    {processedData && <p className="text-sm font-semibold text-green-700 text-center mt-2">{matchRate}%</p>}
  </div>
);

export const VegasPasteArea = ({ onPaste }) => (
  <div className="bg-orange-100 border-4 border-orange-500 rounded-lg p-6 mb-6 shadow-md">
    <h3 className="font-bold text-lg mb-3 text-orange-900">Paste Vegas Lines</h3>
    <p className="text-sm mb-3 text-gray-800 font-medium">
      Visit <a href="https://eatdrinkandsleepfootball.com/fantasy/vegas-odds.html" target="_blank" rel="noopener noreferrer" className="text-orange-700 hover:underline font-semibold">this link</a>, copy the table, then paste below:
    </p>
    <textarea className="w-full h-32 p-3 border-2 border-orange-400 rounded text-sm bg-white focus:border-orange-600 focus:ring-2 focus:ring-orange-300" placeholder="Paste table here..." onBlur={onPaste} />
  </div>
);

export const StatsCard = ({ processedData }) => {
  if (!processedData) return null;
  
  const recentMatchCount = processedData.filter(p => p.recent_matched).length;
  const pfrMatchCount = processedData.filter(p => p.pfr_matched && p.pfr_matched !== 'N/A (DEF)').length;
  const fpMatchCount = processedData.filter(p => p.fp_matched).length;
  const snapMatchCount = processedData.filter(p => p.snap_matched).length;
  
  const recentRate = ((recentMatchCount / processedData.length) * 100).toFixed(1);
  const pfrRate = ((pfrMatchCount / processedData.length) * 100).toFixed(1);
  const fpRate = ((fpMatchCount / processedData.length) * 100).toFixed(1);
  const snapRate = ((snapMatchCount / processedData.length) * 100).toFixed(1);
  
  return (
    <div className="bg-blue-100 border-4 border-blue-500 rounded-lg p-6 mb-6 shadow-md">
      <h3 className="font-bold text-lg mb-4 text-blue-900">📊 Data Match Summary</h3>
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-white rounded-lg p-4 shadow-sm border-2 border-blue-200">
          <div className="text-sm text-gray-700 mb-2 font-medium">PFR Season Stats</div>
          <div className="text-3xl font-bold text-blue-700">{pfrRate}%</div>
          <div className="text-xs text-gray-600 mt-1">{pfrMatchCount}/{processedData.length}</div>
        </div>
        <div className="bg-white rounded-lg p-4 shadow-sm border-2 border-yellow-200">
          <div className="text-sm text-gray-700 mb-2 font-medium">FantasyPros Projections</div>
          <div className="text-3xl font-bold text-yellow-700">{fpRate}%</div>
          <div className="text-xs text-gray-600 mt-1">{fpMatchCount}/{processedData.length}</div>
        </div>
        <div className="bg-white rounded-lg p-4 shadow-sm border-2 border-green-200">
          <div className="text-sm text-gray-700 mb-2 font-medium">Recent Games (Last 4)</div>
          <div className="text-3xl font-bold text-green-700">{recentRate}%</div>
          <div className="text-xs text-gray-600 mt-1">{recentMatchCount}/{processedData.length}</div>
        </div>
        <div className="bg-white rounded-lg p-4 shadow-sm border-2 border-purple-200">
          <div className="text-sm text-gray-700 mb-2 font-medium">Snap Counts</div>
          <div className="text-3xl font-bold text-purple-700">{snapRate}%</div>
          <div className="text-xs text-gray-600 mt-1">{snapMatchCount}/{processedData.length}</div>
        </div>
      </div>
    </div>
  );
};

