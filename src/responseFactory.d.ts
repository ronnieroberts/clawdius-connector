import type { VoiceAsyncResponse, VoiceErrorResponse, VoiceResponseMeta, VoiceSyncResponse } from '../../contracts/voice';

export function syncResponse(requestId: string, text: string, meta?: VoiceResponseMeta): VoiceSyncResponse;
export function asyncAccepted(requestId: string, jobId: string, meta?: VoiceResponseMeta): VoiceAsyncResponse;
export function errorResponse(
  requestId: string,
  code: string,
  message: string,
  retryable?: boolean,
): VoiceErrorResponse;
