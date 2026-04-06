const test = require('node:test');
const assert = require('node:assert/strict');

const {
  mapEnvelopeToLocalPayload,
  normalizeLocalRuntimeError,
  normalizeLocalRuntimeResponse,
} = require('../src/openclawClient');

test('mapEnvelopeToLocalPayload preserves canonical payload.sessionId when present', () => {
  const payload = mapEnvelopeToLocalPayload({
    version: '2026-03-1',
    requestId: 'req-123',
    tenantId: 'tenant-1',
    type: 'assistant.text.async',
    createdAt: '2026-03-26T06:00:00.000Z',
    timeoutMs: 4321,
    source: {
      channel: 'alexa',
      surface: 'voice',
      userId: 'user-1',
    },
    payload: {
      text: 'check status',
      sessionId: 'session-abc',
      sessionMode: 'voice',
      notify: { channel: 'telegram', target: 'telegram:123' },
    },
    policy: {
      toolScope: 'safe',
      confirmationRequired: false,
      allowAsync: true,
    },
  });

  assert.deepEqual(payload, {
    text: 'check status',
    sessionId: 'session-abc',
    toolScope: 'safe',
    notify: { channel: 'telegram', target: 'telegram:123' },
    requestType: 'assistant.text.async',
    timeoutMs: 4321,
    requestEnvelope: {
      version: '2026-03-1',
      requestId: 'req-123',
      tenantId: 'tenant-1',
      type: 'assistant.text.async',
      createdAt: '2026-03-26T06:00:00.000Z',
      timeoutMs: 4321,
      source: {
        channel: 'alexa',
        surface: 'voice',
        userId: 'user-1',
      },
      payload: {
        text: 'check status',
        sessionId: 'session-abc',
        sessionMode: 'voice',
        notify: { channel: 'telegram', target: 'telegram:123' },
      },
      policy: {
        toolScope: 'safe',
        confirmationRequired: false,
        allowAsync: true,
      },
    },
    source: 'clawdius-connector',
  });
});

test('mapEnvelopeToLocalPayload falls back to requestId when canonical sessionId is absent', () => {
  const payload = mapEnvelopeToLocalPayload({
    requestId: 'req-456',
    payload: {
      text: 'check status',
      notify: null,
    },
    policy: {
      toolScope: 'safe',
    },
  });

  assert.deepEqual(payload, {
    text: 'check status',
    sessionId: 'req-456',
    toolScope: 'safe',
    notify: {},
    requestType: 'assistant.text.sync',
    timeoutMs: 8000,
    requestEnvelope: {
      version: '2026-03-1',
      requestId: 'req-456',
      tenantId: undefined,
      type: 'assistant.text.sync',
      createdAt: undefined,
      timeoutMs: 8000,
      source: null,
      payload: {
        text: 'check status',
        sessionId: null,
        sessionMode: 'voice',
        notify: null,
      },
      policy: {
        toolScope: 'safe',
      },
    },
    source: 'clawdius-connector',
  });
});

test('normalizeLocalRuntimeResponse maps canonical error envelopes onto the error path', () => {
  const result = normalizeLocalRuntimeResponse(
    JSON.stringify({
      ok: false,
      error: {
        code: 'POLICY_REJECTED',
        message: 'Blocked by policy.',
        retryable: false,
      },
    }),
    {
      ok: false,
      error: {
        code: 'POLICY_REJECTED',
        message: 'Blocked by policy.',
        retryable: false,
      },
    },
  );

  assert.deepEqual(result, {
    ok: false,
    error: {
      code: 'POLICY_REJECTED',
      message: 'Blocked by policy.',
      retryable: false,
    },
  });
});

test('normalizeLocalRuntimeResponse preserves canonical sync success envelopes', () => {
  const result = normalizeLocalRuntimeResponse(
    JSON.stringify({
      ok: true,
      mode: 'sync',
      reply: {
        text: 'System nominal.',
        speak: 'System nominal.',
        display: 'System nominal.',
      },
    }),
    {
      ok: true,
      mode: 'sync',
      reply: {
        text: 'System nominal.',
        speak: 'System nominal.',
        display: 'System nominal.',
      },
    },
  );

  assert.deepEqual(result, {
    ok: true,
    mode: 'sync',
    replyText: 'System nominal.',
  });
});

test('normalizeLocalRuntimeError preserves structured runtime codes and retryability', () => {
  const result = normalizeLocalRuntimeError(
    503,
    JSON.stringify({
      error: {
        code: 'LOCAL_RUNTIME_UNAVAILABLE',
        message: 'OpenClaw daemon is restarting.',
        retryable: true,
      },
    }),
    {
      error: {
        code: 'LOCAL_RUNTIME_UNAVAILABLE',
        message: 'OpenClaw daemon is restarting.',
        retryable: true,
      },
    },
  );

  assert.deepEqual(result, {
    ok: false,
    error: {
      code: 'LOCAL_RUNTIME_UNAVAILABLE',
      message: 'OpenClaw daemon is restarting.',
      retryable: true,
    },
  });
});

test('normalizeLocalRuntimeError falls back to coarse local-runtime classification for unstructured failures', () => {
  const result = normalizeLocalRuntimeError(502, 'bad gateway', null);

  assert.deepEqual(result, {
    ok: false,
    error: {
      code: 'LOCAL_RUNTIME_UNAVAILABLE',
      message: 'bad gateway',
      retryable: true,
    },
  });
});

test('normalizeLocalRuntimeResponse keeps legacy async replies reachable', () => {
  const result = normalizeLocalRuntimeResponse(
    JSON.stringify({ replyText: 'Queued.', async: true }),
    { replyText: 'Queued.', async: true },
  );

  assert.deepEqual(result, {
    ok: true,
    mode: 'async',
    replyText: 'Queued.',
  });
});

test('forwardRequestToLocalOpenClaw aborts slow local runtime requests using the envelope timeout', async () => {
  const originalFetch = global.fetch;
  const originalSetTimeout = global.setTimeout;
  const originalClearTimeout = global.clearTimeout;
  const cleared = [];
  let timeoutCallback = null;
  let timeoutMs = null;

  global.setTimeout = (fn, ms) => {
    timeoutCallback = fn;
    timeoutMs = ms;
    return 'timeout-id';
  };
  global.clearTimeout = (id) => {
    cleared.push(id);
  };
  global.fetch = async (_url, _options) => {
    timeoutCallback();
    throw new DOMException('This operation was aborted', 'AbortError');
  };

  try {
    const result = await require('../src/openclawClient').forwardRequestToLocalOpenClaw(
      {
        connectorId: 'connector-1',
        openclawLocalUrl: 'http://127.0.0.1:18789',
      },
      {
        requestId: 'req-123',
        tenantId: 'tenant-1',
        type: 'assistant.text.async',
        timeoutMs: 3456,
        payload: {
          text: 'start a long task',
        },
        policy: {
          toolScope: 'safe',
        },
      },
    );

    assert.equal(timeoutMs, 3456);
    assert.equal(cleared.length, 1);
    assert.equal(cleared[0], 'timeout-id');
    assert.deepEqual(result, {
      ok: false,
      error: {
        code: 'TIMEOUT',
        message: 'Local OpenClaw request timed out after 3456ms.',
        retryable: true,
      },
    });
  } finally {
    global.fetch = originalFetch;
    global.setTimeout = originalSetTimeout;
    global.clearTimeout = originalClearTimeout;
  }
});
