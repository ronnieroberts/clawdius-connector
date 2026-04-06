const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  defaultSecretPath,
  loadPersistedSecret,
  normalizeStoreKind,
  persistSecret,
  resolveStoreKind,
} = require('../src/secretStore');

function baseConfig(overrides = {}) {
  return {
    tenantId: 'tenant-1',
    connectorId: 'connector-1',
    bridgeUrl: 'https://bridge.example',
    secretStore: 'file',
    connectorSecretPath: '',
    ...overrides,
  };
}

test('normalizeStoreKind accepts supported values', () => {
  assert.equal(normalizeStoreKind('auto'), 'auto');
  assert.equal(normalizeStoreKind('FILE'), 'file');
  assert.equal(normalizeStoreKind('keychain'), 'keychain');
  assert.equal(normalizeStoreKind('none'), 'none');
});

test('resolveStoreKind prefers keychain on darwin in auto mode', () => {
  const kind = resolveStoreKind(baseConfig({ secretStore: 'auto' }), { platform: 'darwin' });
  assert.equal(kind, 'keychain');
});

test('resolveStoreKind prefers file on non-darwin in auto mode', () => {
  const kind = resolveStoreKind(baseConfig({ secretStore: 'auto' }), { platform: 'linux' });
  assert.equal(kind, 'file');
});

test('defaultSecretPath honors XDG_CONFIG_HOME', () => {
  const secretPath = defaultSecretPath(baseConfig(), {
    XDG_CONFIG_HOME: '/tmp/xdg-config',
  });

  assert.equal(secretPath, '/tmp/xdg-config/clawdius/connectors/tenant-1/connector-1.json');
});

test('persistSecret writes a locked-down local secret file and can load it back', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clawdius-secret-store-'));
  const secretPath = path.join(tempDir, 'connector-secret.json');
  const config = baseConfig({
    secretStore: 'file',
    connectorSecretPath: secretPath,
  });

  persistSecret(config, 'persisted-secret');
  const loaded = loadPersistedSecret(config);

  const fileMode = fs.statSync(secretPath).mode & 0o777;
  const dirMode = fs.statSync(path.dirname(secretPath)).mode & 0o777;

  assert.equal(loaded.secret, 'persisted-secret');
  assert.equal(loaded.store, 'file');
  assert.equal(fileMode, 0o600);
  assert.equal(dirMode, 0o700);
});

test('loadPersistedSecret falls back to file storage when keychain entry is absent', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clawdius-secret-store-'));
  const secretPath = path.join(tempDir, 'connector-secret.json');
  const config = baseConfig({
    secretStore: 'auto',
    connectorSecretPath: secretPath,
  });

  persistSecret({ ...config, secretStore: 'file' }, 'file-secret');

  const loaded = loadPersistedSecret(config, {
    platform: 'darwin',
    execFileSync() {
      const error = new Error('missing');
      error.status = 44;
      throw error;
    },
  });

  assert.equal(loaded.secret, 'file-secret');
  assert.equal(loaded.store, 'file');
});
