const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

function normalizeStoreKind(kind) {
  const normalized = String(kind || 'auto').trim().toLowerCase();
  if (normalized === 'auto' || normalized === 'file' || normalized === 'keychain' || normalized === 'none') {
    return normalized;
  }

  throw new Error(`Unsupported CLAWDIUS_CONNECTOR_SECRET_STORE value: ${kind}`);
}

function sanitizePathSegment(value) {
  return String(value).trim().replace(/[^A-Za-z0-9._-]+/g, '_');
}

function defaultSecretPath(config, env = process.env) {
  const xdgConfigHome = env.XDG_CONFIG_HOME && String(env.XDG_CONFIG_HOME).trim();
  const baseDir = xdgConfigHome || path.join(os.homedir(), '.config');
  return path.join(
    baseDir,
    'clawdius',
    'connectors',
    sanitizePathSegment(config.tenantId),
    `${sanitizePathSegment(config.connectorId)}.json`
  );
}

function resolveFileStorePath(config, env = process.env) {
  return config.connectorSecretPath || defaultSecretPath(config, env);
}

function keychainServiceName(config) {
  return `com.clawdius.connector.${config.tenantId}`;
}

function keychainLabel(config) {
  return `Clawdius connector secret (${config.tenantId}/${config.connectorId})`;
}

function readFileStoreSecret(config, deps = {}) {
  const fileSystem = deps.fs || fs;
  const env = deps.env || process.env;
  const secretPath = resolveFileStorePath(config, env);
  let raw;

  try {
    raw = fileSystem.readFileSync(secretPath, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return '';
    }
    throw error;
  }

  const parsed = JSON.parse(raw);
  const secret = typeof parsed?.connectorSecret === 'string' ? parsed.connectorSecret.trim() : '';
  return secret;
}

function writeFileStoreSecret(config, secret, deps = {}) {
  const fileSystem = deps.fs || fs;
  const env = deps.env || process.env;
  const secretPath = resolveFileStorePath(config, env);
  const secretDir = path.dirname(secretPath);
  const tempPath = `${secretPath}.${process.pid}.tmp`;
  const payload = JSON.stringify({
    version: 1,
    tenantId: config.tenantId,
    connectorId: config.connectorId,
    bridgeUrl: config.bridgeUrl,
    storedAt: new Date().toISOString(),
    connectorSecret: secret,
  }, null, 2) + '\n';

  fileSystem.mkdirSync(secretDir, { recursive: true, mode: 0o700 });
  fileSystem.chmodSync(secretDir, 0o700);
  fileSystem.writeFileSync(tempPath, payload, { mode: 0o600 });
  fileSystem.renameSync(tempPath, secretPath);
  fileSystem.chmodSync(secretPath, 0o600);
}

function readKeychainSecret(config, deps = {}) {
  const execFile = deps.execFileSync || execFileSync;

  try {
    return String(execFile(
      'security',
      [
        'find-generic-password',
        '-s',
        keychainServiceName(config),
        '-a',
        config.connectorId,
        '-w',
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
    )).trim();
  } catch (error) {
    if (error && typeof error.status === 'number') {
      return '';
    }
    throw error;
  }
}

function writeKeychainSecret(config, secret, deps = {}) {
  const execFile = deps.execFileSync || execFileSync;
  execFile(
    'security',
    [
      'add-generic-password',
      '-U',
      '-s',
      keychainServiceName(config),
      '-a',
      config.connectorId,
      '-l',
      keychainLabel(config),
      '-w',
      secret,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
}

function readFromResolvedStore(config, kind, deps = {}) {
  if (kind === 'none') {
    return { secret: '', store: 'none' };
  }

  if (kind === 'keychain') {
    const secret = readKeychainSecret(config, deps);
    if (secret) {
      return { secret, store: 'keychain' };
    }

    const fallbackSecret = readFileStoreSecret(config, deps);
    return fallbackSecret
      ? { secret: fallbackSecret, store: 'file' }
      : { secret: '', store: 'keychain' };
  }

  const secret = readFileStoreSecret(config, deps);
  return { secret, store: 'file' };
}

function resolveStoreKind(config, deps = {}) {
  const requestedKind = normalizeStoreKind(config.secretStore);
  const platform = deps.platform || process.platform;
  if (requestedKind === 'auto') {
    return platform === 'darwin' ? 'keychain' : 'file';
  }
  return requestedKind;
}

function loadPersistedSecret(config, deps = {}) {
  const storeKind = resolveStoreKind(config, deps);
  return readFromResolvedStore(config, storeKind, deps);
}

function persistSecret(config, secret, deps = {}) {
  const value = String(secret || '').trim();
  if (!value) {
    return { persisted: false, store: 'none' };
  }

  const storeKind = resolveStoreKind(config, deps);
  if (storeKind === 'none') {
    return { persisted: false, store: 'none' };
  }

  if (storeKind === 'keychain') {
    writeKeychainSecret(config, value, deps);
    return { persisted: true, store: 'keychain' };
  }

  writeFileStoreSecret(config, value, deps);
  return { persisted: true, store: 'file' };
}

module.exports = {
  defaultSecretPath,
  loadPersistedSecret,
  normalizeStoreKind,
  persistSecret,
  resolveFileStorePath,
  resolveStoreKind,
};
