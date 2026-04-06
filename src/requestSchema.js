const SUPPORTED_TYPES = new Set(['assistant.text.sync', 'assistant.text.async']);
const ALLOWED_TOOL_SCOPES = new Set(['safe']);

function fail(code, message, retryable = false) {
  return { ok: false, error: { code, message, retryable } };
}

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function isNullableString(value) {
  return value === null || typeof value === 'string';
}

function validateCreatedAt(createdAt, nowMs, maxAgeMs, maxFutureSkewMs) {
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) {
    return fail('INVALID_REQUEST', 'createdAt must be a valid ISO-8601 timestamp.');
  }

  if (created < nowMs - maxAgeMs) {
    return fail('EXPIRED_REQUEST', 'Request is older than the allowed age window.');
  }

  if (created > nowMs + maxFutureSkewMs) {
    return fail('INVALID_REQUEST', 'createdAt is too far in the future.');
  }

  return { ok: true, value: created };
}

function validateRequestEnvelope(input, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const maxAgeMs = Number.isFinite(options.maxAgeMs) ? options.maxAgeMs : 120000;
  const maxFutureSkewMs = Number.isFinite(options.maxFutureSkewMs) ? options.maxFutureSkewMs : 30000;

  if (!isObject(input)) {
    return fail('INVALID_REQUEST', 'Request envelope must be an object.');
  }

  const required = ['version', 'requestId', 'tenantId', 'type', 'createdAt', 'payload', 'policy'];
  for (const key of required) {
    if (!(key in input)) {
      return fail('INVALID_REQUEST', `Missing required field: ${key}`);
    }
  }

  if (typeof input.version !== 'string' || !input.version.trim()) {
    return fail('INVALID_REQUEST', 'version must be a non-empty string.');
  }

  if (typeof input.requestId !== 'string' || !input.requestId.trim()) {
    return fail('INVALID_REQUEST', 'requestId must be a non-empty string.');
  }

  if (typeof input.tenantId !== 'string' || !input.tenantId.trim()) {
    return fail('INVALID_REQUEST', 'tenantId must be a non-empty string.');
  }

  if (typeof input.type !== 'string' || !input.type.trim()) {
    return fail('INVALID_REQUEST', 'type must be a non-empty string.');
  }

  if (!SUPPORTED_TYPES.has(input.type)) {
    return fail('UNSUPPORTED_TYPE', `Unsupported request type: ${input.type}`);
  }

  const createdAtCheck = validateCreatedAt(input.createdAt, nowMs, maxAgeMs, maxFutureSkewMs);
  if (!createdAtCheck.ok) {
    return createdAtCheck;
  }

  if (!isObject(input.payload)) {
    return fail('INVALID_REQUEST', 'payload must be an object.');
  }

  if ((input.type === 'assistant.text.sync' || input.type === 'assistant.text.async')) {
    if (typeof input.payload.text !== 'string' || !input.payload.text.trim()) {
      return fail('INVALID_REQUEST', 'payload.text must be a non-empty string for assistant.text.* requests.');
    }
  }

  if (!isObject(input.policy)) {
    return fail('INVALID_REQUEST', 'policy must be an object.');
  }

  if (typeof input.policy.toolScope !== 'string' || !input.policy.toolScope.trim()) {
    return fail('INVALID_REQUEST', 'policy.toolScope must be a non-empty string.');
  }

  if (!ALLOWED_TOOL_SCOPES.has(input.policy.toolScope)) {
    return fail('POLICY_REJECTED', `Unsupported policy.toolScope: ${input.policy.toolScope}`);
  }

  if ('confirmationRequired' in input.policy && typeof input.policy.confirmationRequired !== 'boolean') {
    return fail('INVALID_REQUEST', 'policy.confirmationRequired must be a boolean when provided.');
  }

  if ('allowAsync' in input.policy && typeof input.policy.allowAsync !== 'boolean') {
    return fail('INVALID_REQUEST', 'policy.allowAsync must be a boolean when provided.');
  }

  if ('timeoutMs' in input) {
    if (!Number.isInteger(input.timeoutMs) || input.timeoutMs <= 0 || input.timeoutMs > 30000) {
      return fail('INVALID_REQUEST', 'timeoutMs must be an integer between 1 and 30000 when provided.');
    }
  }

  if ('session' in input) {
    if (!isObject(input.session)) {
      return fail('INVALID_REQUEST', 'session must be an object when provided.');
    }

    if ('sessionId' in input.session && !isNullableString(input.session.sessionId)) {
      return fail('INVALID_REQUEST', 'session.sessionId must be a string or null when provided.');
    }

    if (typeof input.session.sessionMode !== 'string' || !input.session.sessionMode.trim()) {
      return fail('INVALID_REQUEST', 'session.sessionMode must be a non-empty string when session is provided.');
    }

    if ('sessionId' in input.payload && 'sessionId' in input.session) {
      const payloadSessionId = input.payload.sessionId;
      const sessionSessionId = input.session.sessionId;
      if (isNullableString(payloadSessionId) && payloadSessionId !== sessionSessionId) {
        return fail('INVALID_REQUEST', 'payload.sessionId must match session.sessionId when both are provided.');
      }
    }

    if ('sessionMode' in input.payload && input.payload.sessionMode !== input.session.sessionMode) {
      return fail('INVALID_REQUEST', 'payload.sessionMode must match session.sessionMode when both are provided.');
    }
  }

  return { ok: true, value: input };
}

module.exports = {
  validateRequestEnvelope,
  SUPPORTED_TYPES: Array.from(SUPPORTED_TYPES),
  ALLOWED_TOOL_SCOPES: Array.from(ALLOWED_TOOL_SCOPES),
};
