const test = require('node:test');
const assert = require('node:assert/strict');

const { validateRequestEnvelope } = require('../src/requestSchema');

function baseEnvelope() {
  return {
    version: '2026-03-1',
    requestId: 'req-123',
    tenantId: 'tenant-1',
    type: 'assistant.text.sync',
    createdAt: '2026-03-11T12:00:00.000Z',
    timeoutMs: 8000,
    payload: {
      text: 'turn on focus mode',
      sessionId: 'session-123',
      sessionMode: 'voice',
      notify: { channel: 'telegram', target: 'telegram:8077293305' },
    },
    policy: {
      toolScope: 'safe',
      confirmationRequired: false,
      allowAsync: true,
    },
    session: {
      sessionId: 'session-123',
      sessionMode: 'voice',
    },
  };
}

test('accepts a valid sync envelope', () => {
  const nowMs = Date.parse('2026-03-11T12:00:30.000Z');
  const result = validateRequestEnvelope(baseEnvelope(), { nowMs });
  assert.equal(result.ok, true);
});

test('rejects expired requests', () => {
  const nowMs = Date.parse('2026-03-11T12:03:01.000Z');
  const result = validateRequestEnvelope(baseEnvelope(), { nowMs, maxAgeMs: 120000 });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'EXPIRED_REQUEST');
});

test('rejects unsupported types', () => {
  const env = baseEnvelope();
  env.type = 'assistant.shell.exec';
  const nowMs = Date.parse('2026-03-11T12:00:30.000Z');
  const result = validateRequestEnvelope(env, { nowMs });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'UNSUPPORTED_TYPE');
});

test('rejects unsupported tool scope', () => {
  const env = baseEnvelope();
  env.policy.toolScope = 'full';
  const nowMs = Date.parse('2026-03-11T12:00:30.000Z');
  const result = validateRequestEnvelope(env, { nowMs });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'POLICY_REJECTED');
});

test('rejects missing payload text for assistant.text.*', () => {
  const env = baseEnvelope();
  env.payload.text = '  ';
  const nowMs = Date.parse('2026-03-11T12:00:30.000Z');
  const result = validateRequestEnvelope(env, { nowMs });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'INVALID_REQUEST');
});

test('rejects mismatched canonical session identifiers', () => {
  const env = baseEnvelope();
  env.session.sessionId = 'session-999';
  const nowMs = Date.parse('2026-03-11T12:00:30.000Z');
  const result = validateRequestEnvelope(env, { nowMs });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'INVALID_REQUEST');
});
