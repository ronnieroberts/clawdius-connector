const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const ENTRY_PATH = require.resolve('../src/requestHandler');

function buildEnvelope(overrides = {}) {
  return {
    version: '2026-03-1',
    requestId: 'req-123',
    tenantId: 'tenant-1',
    type: 'assistant.text.sync',
    createdAt: new Date().toISOString(),
    payload: {
      text: 'check status',
      sessionId: 'session-1',
      notify: { channel: 'telegram', target: 'telegram:1' },
    },
    policy: {
      toolScope: 'safe',
      confirmationRequired: false,
      allowAsync: true,
    },
    ...overrides,
  };
}

async function withRequestHandler(forwardResult, testFn) {
  const originalLoad = Module._load;

  Module._load = function patchedLoad(request, parent, isMain) {
    if (parent && parent.filename === ENTRY_PATH && request === './openclawClient') {
      return {
        forwardRequestToLocalOpenClaw: async () => forwardResult,
      };
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  delete require.cache[ENTRY_PATH];
  const { handleConnectorRequest } = require(ENTRY_PATH);

  try {
    await testFn(handleConnectorRequest);
  } finally {
    delete require.cache[ENTRY_PATH];
    Module._load = originalLoad;
  }
}

test('sync requests preserve local async acceptance instead of flattening to sync', async () => {
  await withRequestHandler(
    {
      ok: true,
      mode: 'async',
      replyText: 'Working on it.',
      job: {
        jobId: 'job-123',
        status: 'accepted',
      },
    },
    async (handleConnectorRequest) => {
      const result = await handleConnectorRequest(
        { tenantId: 'tenant-1', connectorId: 'connector-1' },
        buildEnvelope(),
      );

      assert.deepEqual(result, {
        ok: true,
        requestId: 'req-123',
        mode: 'async',
        reply: {
          speak: 'Got it. I will send you a message when it is done.',
          display: 'Task accepted; async completion pending.',
        },
        job: {
          jobId: 'job-123',
          status: 'accepted',
        },
        meta: {
          connectorId: 'connector-1',
        },
      });
    },
  );
});

test('async requests forward to local runtime and return its sync completion when available', async () => {
  await withRequestHandler(
    {
      ok: true,
      mode: 'sync',
      replyText: 'Finished quickly.',
    },
    async (handleConnectorRequest) => {
      const result = await handleConnectorRequest(
        { tenantId: 'tenant-1', connectorId: 'connector-1' },
        buildEnvelope({ type: 'assistant.text.async' }),
      );

      assert.deepEqual(result, {
        ok: true,
        requestId: 'req-123',
        mode: 'sync',
        reply: {
          text: 'Finished quickly.',
          speak: 'Finished quickly.',
          display: 'Finished quickly.',
        },
        meta: {
          connectorId: 'connector-1',
        },
      });
    },
  );
});
