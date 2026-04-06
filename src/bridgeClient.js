const logger = require('./logger');

function authHeaders(config) {
  return {
    'content-type': 'application/json',
    'x-clawdius-tenant-id': config.tenantId,
    'x-clawdius-connector-id': config.connectorId,
    'authorization': `Bearer ${config.connectorSecret}`,
  };
}

function endpoint(config, path) {
  return new URL(path, config.bridgeUrl).toString();
}

function normalizeBridgeError(body, raw, status) {
  if (body && typeof body === 'object' && body.error && typeof body.error === 'object') {
    return {
      code: body.error.code || 'BRIDGE_ERROR',
      message: body.error.message || raw || 'bridge request failed',
      retryable: !!body.error.retryable,
      status,
    };
  }

  if (typeof body?.error === 'string') {
    return {
      code: status === 401 ? 'UNAUTHENTICATED' : 'BRIDGE_ERROR',
      message: body.error,
      retryable: false,
      status,
    };
  }

  return {
    code: status === 401 ? 'UNAUTHENTICATED' : 'BRIDGE_ERROR',
    message: raw || 'bridge request failed',
    retryable: false,
    status,
  };
}

function isTerminalConnectorStateError(code) {
  return code === 'CONNECTOR_REVOKED' || code === 'CREDENTIAL_EXPIRED';
}

function connectorMetadata(config) {
  return {
    tenantId: config.tenantId,
    connectorId: config.connectorId,
    version: '0.1.0',
    capabilities: {
      textSync: true,
      textAsync: true,
      localForwarding: true,
      pollLoop: true,
    },
  };
}

async function postJson(url, body, headers) {
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }

  return {
    ok: res.ok,
    status: res.status,
    body: json,
    raw: text,
  };
}

async function enrollConnector(config) {
  const url = endpoint(config, '/v1/connectors/enroll');
  const payload = {
    ...connectorMetadata(config),
    enrollmentCode: config.enrollmentCode,
    transport: {
      mode: 'outbound-http',
    },
  };

  logger.info('connector.enroll.request', {
    connectorId: config.connectorId,
    bridgeUrl: config.bridgeUrl,
    path: '/v1/connectors/enroll',
  });

  const result = await postJson(url, payload, { 'content-type': 'application/json' });
  if (!result.ok) {
    logger.warn('connector.enroll.rejected', {
      connectorId: config.connectorId,
      status: result.status,
      response: result.body || result.raw || null,
    });

    return {
      ok: false,
      error: normalizeBridgeError(result.body, result.raw, result.status),
    };
  }

  logger.info('connector.enroll.accepted', {
    connectorId: config.connectorId,
    status: result.status,
  });

  return {
    ok: true,
    connectorSecret: result.body?.connectorSecret || '',
    enrollment: result.body || {},
  };
}

async function registerConnector(config) {
  const url = endpoint(config, '/v1/connectors/register');
  const payload = {
    ...connectorMetadata(config),
    transport: {
      mode: 'outbound-http',
    },
  };

  logger.info('connector.register.request', {
    connectorId: config.connectorId,
    bridgeUrl: config.bridgeUrl,
    path: '/v1/connectors/register',
  });

  const result = await postJson(url, payload, authHeaders(config));
  if (!result.ok) {
    logger.warn('connector.register.rejected', {
      connectorId: config.connectorId,
      status: result.status,
      response: result.body || result.raw || null,
    });

    return {
      ok: false,
      error: normalizeBridgeError(result.body, result.raw, result.status),
    };
  }

  logger.info('connector.register.accepted', {
    connectorId: config.connectorId,
    status: result.status,
  });

  return {
    ok: true,
    mode: 'http',
    registration: result.body || {},
  };
}

async function sendHeartbeat(config) {
  const url = endpoint(config, '/v1/connectors/heartbeat');
  const payload = {
    ...connectorMetadata(config),
    status: 'ready',
    timestamp: new Date().toISOString(),
  };

  const result = await postJson(url, payload, authHeaders(config));
  if (!result.ok) {
    logger.warn('connector.heartbeat.rejected', {
      connectorId: config.connectorId,
      status: result.status,
      response: result.body || result.raw || null,
    });
    return {
      ok: false,
      error: normalizeBridgeError(result.body, result.raw, result.status),
    };
  }

  logger.info('connector.heartbeat.accepted', {
    connectorId: config.connectorId,
    status: result.status,
  });
  return {
    ok: true,
    heartbeat: result.body || {},
  };
}

async function pollForWork(config) {
  const url = endpoint(config, '/v1/connectors/poll');
  const payload = {
    ...connectorMetadata(config),
    timestamp: new Date().toISOString(),
  };

  const result = await postJson(url, payload, authHeaders(config));
  if (!result.ok) {
    logger.warn('connector.poll.rejected', {
      connectorId: config.connectorId,
      status: result.status,
      response: result.body || result.raw || null,
    });
    return {
      ok: false,
      error: normalizeBridgeError(result.body, result.raw, result.status),
    };
  }

  return {
    ok: true,
    workAvailable: !!result.body?.work,
    work: result.body?.work || null,
  };
}

async function submitResult(config, requestId, resultEnvelope) {
  const url = endpoint(config, '/v1/connectors/result');
  const payload = {
    tenantId: config.tenantId,
    connectorId: config.connectorId,
    requestId,
    result: resultEnvelope,
    timestamp: new Date().toISOString(),
  };

  const result = await postJson(url, payload, authHeaders(config));
  if (!result.ok) {
    logger.warn('connector.result.rejected', {
      connectorId: config.connectorId,
      requestId,
      status: result.status,
      response: result.body || result.raw || null,
    });
    return {
      ok: false,
      error: normalizeBridgeError(result.body, result.raw, result.status),
    };
  }

  logger.info('connector.result.accepted', {
    connectorId: config.connectorId,
    requestId,
    status: result.status,
  });
  return {
    ok: true,
    result: result.body || {},
  };
}

module.exports = {
  enrollConnector,
  registerConnector,
  sendHeartbeat,
  pollForWork,
  submitResult,
  authHeaders,
  connectorMetadata,
  isTerminalConnectorStateError,
  normalizeBridgeError,
};
