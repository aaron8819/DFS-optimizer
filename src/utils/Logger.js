/**
 * Centralized logging utility
 * Provides structured logging with levels and environment-based filtering
 */

// Get environment - handle both Vite and Jest
// Use a function to defer evaluation and avoid Babel parsing issues
const getEnv = () => {
  // Check for Jest environment mock first (global.import.meta.env from jest.setup.js)
  if (typeof global !== 'undefined' && global.import && global.import.meta && global.import.meta.env) {
    return global.import.meta.env;
  }
  
  // Check if we're in Jest/Node environment
  if (typeof process !== 'undefined' && process.env && 
      (process.env.JEST_WORKER_ID !== undefined || process.env.NODE_ENV === 'test')) {
    return {
      DEV: process.env.NODE_ENV !== 'production',
      PROD: process.env.NODE_ENV === 'production',
    };
  }
  
  // In Vite, import.meta.env is available and will be replaced at build time
  // This will cause a syntax error in Jest, but Jest should use the checks above
  // We need to use a string-based approach that Babel can transform
  // Using a workaround: access via a variable that Babel won't parse eagerly
  try {
    // This will work in Vite (replaced at build time)
    // In Jest, this will throw, but we should have caught it above
    const meta = 'import.meta';
    // eslint-disable-next-line no-eval
    return eval(meta + '.env');
  } catch (e) {
    // Fallback
    return {
      DEV: true,
      PROD: false,
    };
  }
};

const env = getEnv();

const isDevelopment = env.DEV;
const isProduction = env.PROD;

// Logging levels
const LOG_LEVELS = {
  DEBUG: 0,
  INFO: 1,
  WARN: 2,
  ERROR: 3,
  NONE: 4
};

// Current log level (can be adjusted via environment or config)
let currentLogLevel = isDevelopment ? LOG_LEVELS.DEBUG : LOG_LEVELS.WARN;

/**
 * Format log message with timestamp and level
 */
const formatMessage = (level, message, ...args) => {
  const timestamp = new Date().toISOString();
  const prefix = `[${timestamp}] [${level}]`;
  return [prefix, message, ...args];
};

/**
 * Logger utility with different log levels
 */
export const Logger = {
  /**
   * Set the minimum log level
   * @param {string} level - 'DEBUG', 'INFO', 'WARN', 'ERROR', or 'NONE'
   */
  setLevel: (level) => {
    currentLogLevel = LOG_LEVELS[level.toUpperCase()] || LOG_LEVELS.INFO;
  },

  /**
   * Debug logs - only in development
   * Use for detailed debugging information
   */
  debug: (message, ...args) => {
    if (currentLogLevel <= LOG_LEVELS.DEBUG && isDevelopment) {
      console.log(...formatMessage('DEBUG', message, ...args));
    }
  },

  /**
   * Info logs - development and production
   * Use for general information
   */
  info: (message, ...args) => {
    if (currentLogLevel <= LOG_LEVELS.INFO) {
      console.log(...formatMessage('INFO', message, ...args));
    }
  },

  /**
   * Warning logs - always shown
   * Use for warnings that should be noticed
   */
  warn: (message, ...args) => {
    if (currentLogLevel <= LOG_LEVELS.WARN) {
      console.warn(...formatMessage('WARN', message, ...args));
    }
  },

  /**
   * Error logs - always shown
   * Use for errors that need attention
   */
  error: (message, ...args) => {
    if (currentLogLevel <= LOG_LEVELS.ERROR) {
      console.error(...formatMessage('ERROR', message, ...args));
    }
  },

  /**
   * Group logs together (for better organization)
   */
  group: (label) => {
    if (isDevelopment) {
      console.group(label);
    }
  },

  /**
   * End a log group
   */
  groupEnd: () => {
    if (isDevelopment) {
      console.groupEnd();
    }
  },

  /**
   * Log a table (useful for arrays/objects)
   */
  table: (data) => {
    if (isDevelopment && currentLogLevel <= LOG_LEVELS.DEBUG) {
      console.table(data);
    }
  }
};

// Export log levels for external use
export { LOG_LEVELS };

