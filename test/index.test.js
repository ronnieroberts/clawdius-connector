const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');

const ENTRY_PATH = require.resolve('../src/index');

function createLogger() {
  return {
    infoCalls: [],
    warnCalls: [],
    errorCalls: [],
    info(message, meta) {
      this.infoCalls.push({ message, meta });
    },
    warn(message, meta) {
      this.warnCalls.push({ message, meta });
    },
    error(message, meta) {
      this.errorCalls.push({ message, meta });
    },
  };
}

async function loadConnectorRuntime(overrides = {}) {
  const originalLoad = Module._load;
  const originalSetInterval = global.setInterval;
  const originalExit = process.exit;
  const logger = createLogger();
  const intervals = [];
  const exitCalls = [];

  const bridgeClient = {
    enrollConnector: async () => ({
      ok: true,
      connectorSecret: 'enrolled-secret',
      enrollment: { secretExpiresAtMs: 1234567890 },
    }),
    registerConnector: async () => ({ ok: true, mode: 'http' }),
    sendHeartbeat: async () => ({ ok: true, heartbeat: {} }),
    pollForWork: async () => ({ ok: true, workAvailable: false, work: null }),
    submitResult: async () => ({ ok: true, result: {} }),
    isTerminalConnectorStateError: (code) => code === 'CONNECTOR_REVOKED' || code === 'CREDENTIAL_EXPIRED',
    ...overrides.bridgeClient,
  };

  const requestHandler = {
    handleConnectorRequest: async () => ({ ok: true, requestId: 'req-1', mode: 'sync' }),
    ...overrides.requestHandler,
  };

  const secretStore = {
    loadPersistedSecret: () => ({ secret: '', store: 'file' }),
    persistSecret: () => ({ persisted: true, store: 'file' }),
    ...overrides.secretStore,
  };

  const config = {
    tenantId: 'tenant-1',
    connectorId: 'connector-1',
    bridgeUrl: 'https://bridge.example',
    connectorSecret: '',
    enrollmentCode: 'enroll-123',
    secretStore: 'file',
    connectorSecretPath: '',
    openclawLocalUrl: 'http://127.0.0.1:18789',
    heartbeatMs: 30000,
    ...overrides.config,
  };

  Module._load = function patchedLoad(request, parent, isMain) {
    if (parent && parent.filename === ENTRY_PATH) {
      if (request === './config') return { loadConfig: () => config };
      if (request === './logger') return logger;
      if (request === './bridgeClient') return bridgeClient;
      if (request === './requestHandler') return requestHandler;
      if (request === './secretStore') return secretStore;
    }

    return originalLoad.call(this, request, parent, isMain);
  };

  global.setInterval = (fn, ms) => {
    intervals.push({ fn, ms });
    return intervals.length;
  };

  process.exit = (code) => {
    exitCalls.push(code);
    throw new Error(`process.exit:${code}`);
  };

  delete require.cache[ENTRY_PATH];
  require(ENTRY_PATH);
  await new Promise((resolve) => setImmediate(resolve));

  return {
    logger,
    intervals,
    exitCalls,
    cleanup() {
      delete require.cache[ENTRY_PATH];
      Module._load = originalLoad;
      global.setInterval = originalSetInterval;
      process.exit = originalExit;
    },
  };
}

test('connector loads a persisted secret before enrollment', async () => {
  let enrollCalls = 0;
  let registeredSecret = null;
  const runtime = await loadConnectorRuntime({
    config: {
      connectorSecret: '',
      enrollmentCode: '',
    },
    bridgeClient: {
      enrollConnector: async () => {
        enrollCalls += 1;
        return { ok: false };
      },
      registerConnector: async (config) => {
        registeredSecret = config.connectorSecret;
        return { ok: true, mode: 'http' };
      },
    },
    secretStore: {
      loadPersistedSecret: () => ({ secret: 'stored-secret', store: 'keychain' }),
      persistSecret: () => ({ persisted: true, store: 'keychain' }),
    },
  });

  try {
    assert.equal(enrollCalls, 0);
    assert.equal(registeredSecret, 'stored-secret');
    assert.equal(runtime.logger.infoCalls.some((call) => call.message === 'connector.secret.loaded'), true);
    assert.equal(runtime.logger.infoCalls.some((call) => call.message === 'connector.secret.persisted'), false);
  } finally {
    runtime.cleanup();
  }
});

test('connector persists newly enrolled secret', async () => {
  const persisted = [];
  const runtime = await loadConnectorRuntime({
    config: {
      connectorSecret: '',
      enrollmentCode: 'enroll-123',
    },
    secretStore: {
      loadPersistedSecret: () => ({ secret: '', store: 'file' }),
      persistSecret: (config, secret) => {
        persisted.push({ connectorId: config.connectorId, secret });
        return { persisted: true, store: 'file' };
      },
    },
  });

  try {
    assert.deepEqual(persisted, [{
      connectorId: 'connector-1',
      secret: 'enrolled-secret',
    }]);
    assert.equal(runtime.logger.infoCalls.some((call) => call.message === 'connector.enrolled'), true);
    assert.equal(runtime.logger.infoCalls.some((call) => call.message === 'connector.secret.persisted'), true);
  } finally {
    runtime.cleanup();
  }
});

test('connector persists env-provided secret for future runs', async () => {
  const persisted = [];
  const runtime = await loadConnectorRuntime({
    config: {
      connectorSecret: 'env-secret',
      enrollmentCode: '',
    },
    secretStore: {
      persistSecret: (config, secret) => {
        persisted.push({ connectorId: config.connectorId, secret });
        return { persisted: true, store: 'keychain' };
      },
    },
  });

  try {
    assert.deepEqual(persisted, [{
      connectorId: 'connector-1',
      secret: 'env-secret',
    }]);
  } finally {
    runtime.cleanup();
  }
});
