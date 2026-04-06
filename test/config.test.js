const test = require('node:test');
const assert = require('node:assert/strict');

const { loadConfig } = require('../src/config');

function withEnv(env, fn) {
  const original = {};
  for (const key of Object.keys(env)) {
    original[key] = process.env[key];
    if (env[key] === null) {
      delete process.env[key];
    } else {
      process.env[key] = env[key];
    }
  }

  try {
    return fn();
  } finally {
    for (const key of Object.keys(env)) {
      if (original[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = original[key];
      }
    }
  }
}

test('loadConfig includes connector secret store settings', () => {
  const config = withEnv({
    CLAWDIUS_TENANT_ID: 'tenant-1',
    CLAWDIUS_CONNECTOR_ID: 'connector-1',
    CLAWDIUS_BRIDGE_URL: 'https://bridge.example',
    CLAWDIUS_CONNECTOR_SECRET: null,
    CLAWDIUS_ENROLLMENT_CODE: 'enroll-123',
    CLAWDIUS_CONNECTOR_SECRET_STORE: 'file',
    CLAWDIUS_CONNECTOR_SECRET_PATH: '/tmp/clawdius-secret.json',
  }, () => loadConfig());

  assert.equal(config.secretStore, 'file');
  assert.equal(config.connectorSecretPath, '/tmp/clawdius-secret.json');
  assert.equal(config.enrollmentCode, 'enroll-123');
});
