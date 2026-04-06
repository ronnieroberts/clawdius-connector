import type {
  VoiceRequest,
  VoiceRequestType,
  VoiceValidationOptions,
  VoiceValidationResult,
  VoiceToolScope,
} from '../../contracts/voice';

export function validateRequestEnvelope(input: unknown, options?: VoiceValidationOptions): VoiceValidationResult;
export const SUPPORTED_TYPES: readonly VoiceRequestType[];
export const ALLOWED_TOOL_SCOPES: readonly VoiceToolScope[];
export type ValidatedVoiceRequest = VoiceRequest;
