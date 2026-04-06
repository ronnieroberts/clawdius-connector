const logger = require('./logger');
const { validateRequestEnvelope } = require('./requestSchema');
const { syncResponse, asyncAccepted, errorResponse } = require('./responseFactory');
const { forwardRequestToLocalOpenClaw } = require('./openclawClient');

function buildConnectorSuccessResponse(config, request, result) {
  if (result.mode === 'async') {
    return asyncAccepted(
      request.requestId,
      result.job?.jobId || `job_${request.requestId}`,
      { connectorId: config.connectorId },
    );
  }

  return syncResponse(request.requestId, result.replyText || 'Okay.', {
    connectorId: config.connectorId,
  });
}

async function handleConnectorRequest(config, envelope) {
  const validated = validateRequestEnvelope(envelope);
  if (!validated.ok) {
    return validated;
  }

  const request = validated.value;
  if (request.tenantId !== config.tenantId) {
    return errorResponse(request.requestId, 'FORBIDDEN', 'Tenant mismatch.', false);
  }

  logger.info('connector.request.received', {
    connectorId: config.connectorId,
    requestId: request.requestId,
    type: request.type,
  });

  switch (request.type) {
    case 'assistant.text.sync': {
      const result = await forwardRequestToLocalOpenClaw(config, request);
      if (!result.ok) {
        return errorResponse(
          request.requestId,
          result.error?.code || 'LOCAL_RUNTIME_UNAVAILABLE',
          result.error?.message || 'Local runtime unavailable.',
          !!result.error?.retryable,
        );
      }
      return buildConnectorSuccessResponse(config, request, result);
    }

    case 'assistant.text.async': {
      if (request.policy.allowAsync === false) {
        return errorResponse(request.requestId, 'POLICY_REJECTED', 'Async execution is disabled by policy.', false);
      }

      const result = await forwardRequestToLocalOpenClaw(config, request);
      if (!result.ok) {
        return errorResponse(
          request.requestId,
          result.error?.code || 'LOCAL_RUNTIME_UNAVAILABLE',
          result.error?.message || 'Local runtime unavailable.',
          !!result.error?.retryable,
        );
      }
      return buildConnectorSuccessResponse(config, request, result);
    }

    default:
      return errorResponse(request.requestId, 'UNSUPPORTED_TYPE', `Unsupported request type: ${request.type}`, false);
  }
}

module.exports = { handleConnectorRequest };
