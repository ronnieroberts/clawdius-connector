function required(name) {
  const value = process.env[name];
  if (!value || !String(value).trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return String(value).trim();
}

function optional(name, fallback) {
  const value = process.env[name];
  return value && String(value).trim() ? String(value).trim() : fallback;
}

function loadConfig() {
  return {
    tenantId: required('CLAWDIUS_TENANT_ID'),
    connectorId: required('CLAWDIUS_CONNECTOR_ID'),
    bridgeUrl: required('CLAWDIUS_BRIDGE_URL'),
    connectorSecret: optional('CLAWDIUS_CONNECTOR_SECRET', ''),
    enrollmentCode: optional('CLAWDIUS_ENROLLMENT_CODE', ''),
    secretStore: optional('CLAWDIUS_CONNECTOR_SECRET_STORE', 'auto'),
    connectorSecretPath: optional('CLAWDIUS_CONNECTOR_SECRET_PATH', ''),
    openclawLocalUrl: optional('OPENCLAW_LOCAL_URL', 'http://127.0.0.1:18789'),
    heartbeatMs: Number(optional('CLAWDIUS_HEARTBEAT_MS', '30000')),
  };
}

module.exports = { loadConfig };
