/**
 * Preload module for hiding Electron windows during child process execution
 * This module wraps child_process spawn/spawnSync/execFile/execFileSync/exec/execSync
 * to default windowsHide: true on Windows platforms.
 */

const cp = require('child_process');
const path = require('path');

// Store original methods
const originalSpawn = cp.spawn;
const originalSpawnSync = cp.spawnSync;
const originalExecFile = cp.execFile;
const originalExecFileSync = cp.execFileSync;
const originalExec = cp.exec;
const originalExecSync = cp.execSync;

/**
 * Wraps options to set windowsHide: true on Windows by default
 */
function wrapOptions(options = {}) {
  if (process.platform === 'win32') {
    return {
      ...options,
      windowsHide: options.windowsHide !== undefined ? options.windowsHide : true
    };
  }
  return options;
}

// Override spawn
cp.spawn = function(cmd, args, options) {
  const wrappedOptions = wrapOptions(options);
  return originalSpawn.call(this, cmd, args, wrappedOptions);
};

// Override spawnSync
cp.spawnSync = function(cmd, args, options) {
  const wrappedOptions = wrapOptions(options);
  return originalSpawnSync.call(this, cmd, args, wrappedOptions);
};

// Override execFile
cp.execFile = function(cmd, args, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  const wrappedOptions = wrapOptions(options);
  return originalExecFile.call(this, cmd, args || [], wrappedOptions, callback);
};

// Override execFileSync
cp.execFileSync = function(cmd, args, options) {
  const wrappedOptions = wrapOptions(options);
  return originalExecFileSync.call(this, cmd, args || [], wrappedOptions);
};

// Override exec
cp.exec = function(cmd, options, callback) {
  if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  const wrappedOptions = wrapOptions(options);
  return originalExec.call(this, cmd, wrappedOptions, callback);
};

// Override execSync
cp.execSync = function(cmd, options) {
  const wrappedOptions = wrapOptions(options);
  return originalExecSync.call(this, cmd, wrappedOptions);
};

module.exports = {
  spawn: cp.spawn,
  spawnSync: cp.spawnSync,
  execFile: cp.execFile,
  execFileSync: cp.execFileSync,
  exec: cp.exec,
  execSync: cp.execSync
};