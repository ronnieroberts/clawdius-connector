const { loadConfig } = require('./config');
const logger = require('./logger');
const {
  enrollConnector,
  registerConnector,
  sendHeartbeat,
  pollForWork,
  submitResult,
  isTerminalConnectorStateError,
} = require('./bridgeClient');
const { handleConnectorRequest } = require('./requestHandler');
const { loadPersistedSecret, persistSecret } = require('./secretStore');

function exitForTerminalConnectorError(config, stage, error) {
  if (!isTerminalConnectorStateError(error?.code)) {
    return false;
  }

  logger.error('connector.auth.terminal', {
    connectorId: config.connectorId,
    stage,
    code: error.code,
    message: error.message || 'terminal connector auth failure',
  });
  process.exit(1);
  return true;
}

async function runPollCycle(config) {
  const polled = await pollForWork(config);
  if (!polled.ok) {
    if (exitForTerminalConnectorError(config, 'poll', polled.error)) {
      return;
    }
    logger.warn('connector.poll.failed', {
      connectorId: config.connectorId,
      code: polled.error?.code || null,
      error: polled.error?.message || 'poll failed',
    });
    return;
  }

  if (!polled.workAvailable || !polled.work) {
    return;
  }

  const request = polled.work;
  const resultEnvelope = await handleConnectorRequest(config, request);
  const submitted = await submitResult(config, request.requestId || 'unknown', resultEnvelope);
  if (!submitted.ok) {
    if (exitForTerminalConnectorError(config, 'result', submitted.error)) {
      return;
    }
    logger.warn('connector.result.failed', {
      connectorId: config.connectorId,
      requestId: request.requestId || 'unknown',
      code: submitted.error?.code || null,
      error: submitted.error?.message || 'result submit failed',
    });
  }
}

async function main() {
  const config = loadConfig();
  let connectorSecretSource = config.connectorSecret ? 'env' : 'none';

  logger.info('connector.starting', {
    tenantId: config.tenantId,
    connectorId: config.connectorId,
    bridgeUrl: config.bridgeUrl,
    openclawLocalUrl: config.openclawLocalUrl,
    heartbeatMs: config.heartbeatMs,
  });

  if (!config.connectorSecret) {
    const storedSecret = loadPersistedSecret(config);
    if (storedSecret.secret) {
      config.connectorSecret = storedSecret.secret;
      connectorSecretSource = 'store';
      logger.info('connector.secret.loaded', {
        connectorId: config.connectorId,
        store: storedSecret.store,
      });
    }
  }

  if (!config.connectorSecret) {
    if (!config.enrollmentCode) {
      throw new Error('Connector requires CLAWDIUS_CONNECTOR_SECRET or CLAWDIUS_ENROLLMENT_CODE');
    }

    const enrollment = await enrollConnector(config);
    if (!enrollment.ok || !enrollment.connectorSecret) {
      throw new Error(enrollment.error?.code || enrollment.error?.message || 'Connector enrollment failed');
    }

    config.connectorSecret = enrollment.connectorSecret;
    connectorSecretSource = 'enrollment';
    logger.info('connector.enrolled', {
      connectorId: config.connectorId,
      secretExpiresAtMs: enrollment.enrollment?.secretExpiresAtMs || null,
    });
  }

  if (connectorSecretSource !== 'store') {
    const persisted = persistSecret(config, config.connectorSecret);
    if (persisted.persisted) {
      logger.info('connector.secret.persisted', {
        connectorId: config.connectorId,
        store: persisted.store,
        source: connectorSecretSource,
      });
    }
  }

  const registration = await registerConnector(config);
  if (!registration.ok) {
    throw new Error(registration.error?.code || registration.error?.message || 'Connector registration failed');
  }

  logger.info('connector.started', {
    connectorId: config.connectorId,
    mode: registration.mode,
  });

  setInterval(async () => {
    try {
      const heartbeat = await sendHeartbeat(config);
      if (!heartbeat.ok) {
        if (exitForTerminalConnectorError(config, 'heartbeat', heartbeat.error)) {
          return;
        }
        logger.warn('connector.heartbeat.rejected', {
          connectorId: config.connectorId,
          code: heartbeat.error?.code || null,
          error: heartbeat.error?.message || 'heartbeat failed',
        });
      }
    } catch (error) {
      logger.error('connector.heartbeat.failed', {
        connectorId: config.connectorId,
        error: error.message,
      });
    }
  }, config.heartbeatMs);

  setInterval(async () => {
    try {
      await runPollCycle(config);
    } catch (error) {
      logger.error('connector.poll.cycle.failed', {
        connectorId: config.connectorId,
        error: error.message,
      });
    }
  }, 5000);
}

main().catch((error) => {
  logger.error('connector.fatal', { error: error.message });
  process.exit(1);
});
