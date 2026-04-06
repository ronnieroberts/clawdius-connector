const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeBridgeError, isTerminalConnectorStateError } = require('../src/bridgeClient');

test('normalizes structured bridge auth failures', () => {
  const error = normalizeBridgeError({
    ok: false,
    error: {
      code: 'CONNECTOR_REVOKED',
      message: 'connector credentials have been revoked',
      retryable: false,
    },
  }, '', 403);

  assert.equal(error.code, 'CONNECTOR_REVOKED');
  assert.equal(error.message, 'connector credentials have been revoked');
  assert.equal(error.retryable, false);
  assert.equal(error.status, 403);
});

test('marks revoked and expired connector state failures as terminal', () => {
  assert.equal(isTerminalConnectorStateError('CONNECTOR_REVOKED'), true);
  assert.equal(isTerminalConnectorStateError('CREDENTIAL_EXPIRED'), true);
  assert.equal(isTerminalConnectorStateError('UNAUTHENTICATED'), false);
});
