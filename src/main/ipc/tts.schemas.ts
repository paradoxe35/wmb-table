import { z } from 'zod';
import {
    TTS_CLONE_MAX_UPLOAD_BYTES,
    normalizeOpenAiTtsBaseUrl,
    type OpenAiServerTarget,
} from '@shared/openai-tts-server';
import {
    TTS_PROVIDER_TYPES,
    type TtsProviderType,
    type TtsVoiceCloneRequest,
} from '@shared/tts.types';

const MAX_URL_LENGTH = 2_048;
const MAX_KEY_LENGTH = 4_096;
const MAX_LABEL_LENGTH = 255;
const MAX_BASE64_LENGTH = Math.ceil(TTS_CLONE_MAX_UPLOAD_BYTES / 3) * 4;

const notBlank = (value: string) => value.trim().length > 0;

const httpBaseUrlSchema = z
    .string()
    .max(MAX_URL_LENGTH)
    .refine((value) => normalizeOpenAiTtsBaseUrl(value).ok, 'Must be an http(s) URL');

export const openAiServerTargetSchema: z.ZodType<OpenAiServerTarget> = z.discriminatedUnion(
    'kind',
    [
        z.strictObject({ kind: z.literal('official') }),
        z.strictObject({
            kind: z.literal('custom'),
            baseUrl: httpBaseUrlSchema,
            serverApiKey: z.string().max(MAX_KEY_LENGTH).optional(),
        }),
    ],
);

const labelSchema = z.string().max(MAX_LABEL_LENGTH);
const audioBase64Schema = z.string().max(MAX_BASE64_LENGTH, 'Audio over 10 MB');

export const voiceCloneInputSchema: z.ZodType<TtsVoiceCloneRequest> = z.object({
    name: labelSchema.refine(notBlank, 'Must not be empty'),
    audioBase64: audioBase64Schema,
    language: z.string().max(35).optional(),
    sample: z.object({ mimeType: labelSchema, fileName: labelSchema }).optional(),
    consent: z
        .object({ audioBase64: audioBase64Schema, mimeType: labelSchema, fileName: labelSchema })
        .optional(),
});

export const clonedVoiceIdSchema = z.string().min(1).max(200);

export const ttsProviderTypeSchema = z.enum(
    TTS_PROVIDER_TYPES as [TtsProviderType, ...TtsProviderType[]],
);

export function parseTtsInput<T>(schema: z.ZodType<T>, value: unknown, label: string): T {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    throw new Error(`Invalid ${label}: ${z.prettifyError(result.error)}`);
}
