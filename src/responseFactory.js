function syncResponse(requestId, text, meta = {}) {
  return {
    ok: true,
    requestId,
    mode: 'sync',
    reply: {
      text,
      speak: text,
      display: text,
    },
    meta,
  };
}

function asyncAccepted(requestId, jobId, meta = {}) {
  return {
    ok: true,
    requestId,
    mode: 'async',
    reply: {
      speak: 'Got it. I will send you a message when it is done.',
      display: 'Task accepted; async completion pending.',
    },
    job: {
      jobId,
      status: 'accepted',
    },
    meta,
  };
}

function errorResponse(requestId, code, message, retryable = false) {
  return {
    ok: false,
    requestId,
    error: {
      code,
      message,
      retryable,
    },
  };
}

module.exports = {
  syncResponse,
  asyncAccepted,
  errorResponse,
};
