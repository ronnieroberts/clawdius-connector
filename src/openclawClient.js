const logger = require('./logger');
const DEFAULT_LOCAL_TIMEOUT_MS = 8000;

function endpoint(config) {
  return new URL('/hooks/clawdius', config.openclawLocalUrl).toString();
}

// Local OpenClaw still accepts a flatter request body, so preserve the
// canonical request envelope alongside the compatibility fields it needs today.
function mapEnvelopeToLocalPayload(envelope) {
  const normalizedTimeoutMs = Number.isInteger(envelope.timeoutMs) && envelope.timeoutMs > 0
    ? envelope.timeoutMs
    : DEFAULT_LOCAL_TIMEOUT_MS;

  return {
    text: envelope.payload?.text || '',
    sessionId: envelope.payload?.sessionId || envelope.requestId,
    toolScope: envelope.policy?.toolScope || 'safe',
    notify: envelope.payload?.notify || {},
    requestType: envelope.type || 'assistant.text.sync',
    timeoutMs: normalizedTimeoutMs,
    requestEnvelope: {
      version: envelope.version || '2026-03-1',
      requestId: envelope.requestId,
      tenantId: envelope.tenantId,
      type: envelope.type || 'assistant.text.sync',
      createdAt: envelope.createdAt,
      timeoutMs: normalizedTimeoutMs,
      source: envelope.source || null,
      payload: {
        text: envelope.payload?.text || '',
        sessionId: envelope.payload?.sessionId || null,
        sessionMode: envelope.payload?.sessionMode || 'voice',
        notify: envelope.payload?.notify || null,
      },
      policy: envelope.policy || {},
    },
    source: 'clawdius-connector',
  };
}

function normalizeLocalRuntimeError(status, text, json) {
  const structuredError = json && typeof json.error === 'object' ? json.error : null;
  const message = typeof structuredError?.message === 'string'
    ? structuredError.message
    : typeof json?.error === 'string'
      ? json.error
      : text || 'Local OpenClaw request failed.';

  return {
    ok: false,
    error: {
      code: typeof structuredError?.code === 'string'
        ? structuredError.code
        : 'LOCAL_RUNTIME_UNAVAILABLE',
      message,
      retryable: typeof structuredError?.retryable === 'boolean'
        ? structuredError.retryable
        : status >= 500,
    },
  };
}

function normalizeCanonicalLocalRuntimeResponse(text, json) {
  if (json?.ok === false) {
    return normalizeLocalRuntimeError(200, text, json);
  }

  if (json?.ok === true && json.mode === 'async') {
    return {
      ok: true,
      mode: 'async',
      job: json.job || null,
      replyText: json.reply?.speak || json.reply?.text || json.reply?.display || text || 'Okay.',
    };
  }

  if (json?.ok === true && json.mode === 'sync') {
    return {
      ok: true,
      mode: 'sync',
      replyText: json.reply?.speak || json.reply?.text || json.reply?.display || text || 'Okay.',
    };
  }

  return null;
}

function normalizeLegacyLocalRuntimeResponse(text, json) {
  if ('async' in json || 'replyText' in json) {
    return {
      ok: true,
      mode: json.async ? 'async' : 'sync',
      replyText: json.replyText || text || 'Okay.',
    };
  }

  return null;
}

function normalizeLocalRuntimeResponse(text, json) {
  if (json && typeof json === 'object') {
    const canonical = normalizeCanonicalLocalRuntimeResponse(text, json);
    if (canonical) return canonical;

    const legacy = normalizeLegacyLocalRuntimeResponse(text, json);
    if (legacy) return legacy;
  }

  return {
    ok: true,
    mode: 'sync',
    replyText: text || 'Okay.',
  };
}

async function forwardRequestToLocalOpenClaw(config, requestEnvelope) {
  const url = endpoint(config);
  const body = mapEnvelopeToLocalPayload(requestEnvelope);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), body.timeoutMs);

  logger.info('connector.forward.request', {
    connectorId: config.connectorId,
    requestId: requestEnvelope.requestId,
    type: requestEnvelope.type,
    openclawLocalUrl: config.openclawLocalUrl,
    timeoutMs: body.timeoutMs,
  });

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = null;
    }

    if (!res.ok) {
      return normalizeLocalRuntimeError(res.status, text, json);
    }

    return normalizeLocalRuntimeResponse(text, json);
  } catch (error) {
    const isAbort = error?.name === 'AbortError';

    logger.error('connector.forward.failed', {
      connectorId: config.connectorId,
      requestId: requestEnvelope.requestId,
      error: error.message,
      timeoutMs: body.timeoutMs,
    });

    return {
      ok: false,
      error: {
        code: isAbort ? 'TIMEOUT' : 'LOCAL_RUNTIME_UNAVAILABLE',
        message: isAbort
          ? `Local OpenClaw request timed out after ${body.timeoutMs}ms.`
          : error.message,
        retryable: true,
      },
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  forwardRequestToLocalOpenClaw,
  mapEnvelopeToLocalPayload,
  normalizeLocalRuntimeError,
  normalizeLocalRuntimeResponse,
};
