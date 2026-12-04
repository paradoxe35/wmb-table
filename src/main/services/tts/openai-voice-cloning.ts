import log from 'electron-log';
import {
    NO_VOICE_CLONING,
    TTS_SERVER_ERRORS,
    type ConsentPhrase,
    type OpenAiTtsConnection,
    type VoiceCloningSupport,
} from '@shared/openai-tts-server';
import { normalizeLanguageCode, type TtsAudioUpload } from '@shared/tts.types';
import {
    callServer,
    getJson,
    httpFailureMessage,
    listItems,
    parseJsonOrNull,
    parseModelList,
    parseVoiceList,
    stringField,
} from './openai-server';

const UPLOAD_TIMEOUT_MS = 120_000;

/** Browsers record `audio/webm;codecs=opus`, which OpenAI refuses; the bytes are plain webm. */
export function uploadBlob(upload: TtsAudioUpload): Blob {
    const type = upload.mimeType.split(';')[0].trim();
    return new Blob([Buffer.from(upload.audioBase64, 'base64')], { type });
}

function appendFile(form: FormData, field: string, upload: TtsAudioUpload): void {
    form.append(field, uploadBlob(upload), upload.fileName);
}

export function consentForm(input: {
    name: string;
    language: string;
    recording: TtsAudioUpload;
}): FormData {
    const form = new FormData();
    form.append('name', input.name);
    form.append('language', input.language);
    appendFile(form, 'recording', input.recording);
    return form;
}

/** `language` is a self-hosted server's extension; OpenAI's own form has none. */
export function voiceForm(input: {
    name: string;
    sample: TtsAudioUpload;
    consentId?: string;
    language?: string;
}): FormData {
    const form = new FormData();
    form.append('name', input.name);
    appendFile(form, 'audio_sample', input.sample);
    if (input.consentId) form.append('consent', input.consentId);
    if (input.language) form.append('language', input.language);
    return form;
}

export function parseConsentPhrases(json: unknown): ConsentPhrase[] {
    const phrases: ConsentPhrase[] = [];
    for (const item of listItems(json, 'data', 'phrases', 'consent_phrases')) {
        const text =
            typeof item === 'string'
                ? item.trim()
                : (stringField(item, 'text') ?? stringField(item, 'phrase'));
        if (!text) continue;
        const language = stringField(item, 'language');
        phrases.push(language ? { text, language: normalizeLanguageCode(language) } : { text });
    }
    return phrases;
}

export function readConsentRequired(json: unknown): boolean | undefined {
    if (!json || typeof json !== 'object') return undefined;
    const record = json as Record<string, unknown>;
    const flag = record.consent_required ?? record.required;
    return typeof flag === 'boolean' ? flag : undefined;
}

export function parseCreatedId(json: unknown): string | undefined {
    return stringField(json, 'id') ?? stringField(json, 'voice_id');
}

const PHRASE_LIST_KEYS = ['data', 'phrases', 'consent_phrases'];

/** `{}` or an error page says nothing about cloning: only a phrase list or the flag counts. */
function isConsentAnswer(json: unknown): boolean {
    if (Array.isArray(json)) return true;
    if (readConsentRequired(json) !== undefined) return true;
    const record = (json ?? {}) as Record<string, unknown>;
    return PHRASE_LIST_KEYS.some((key) => Array.isArray(record[key]));
}

/** The models a server says can use cloned voices; undefined when its models do not say. */
async function modelsThatClone(connection: OpenAiTtsConnection): Promise<string[] | undefined> {
    const models = parseModelList(await getJson(connection, '/models').catch(() => null));
    if (!models.some((model) => model.voiceCloning !== undefined)) return undefined;
    return models.filter((model) => model.voiceCloning).map((model) => model.id);
}

async function listsClonedVoices(connection: OpenAiTtsConnection): Promise<boolean> {
    const voices = parseVoiceList(await getJson(connection, '/audio/voices'));
    return voices.some((voice) => voice.isCloned);
}

/**
 * OpenAI offers cloning to some accounts only, so the clone controls show only when the server
 * answers. A server without consent phrases that already lists a cloned voice clones without
 * consent; one listing only its preset voices does not clone.
 */
export async function fetchVoiceCloningSupport(
    connection: OpenAiTtsConnection,
): Promise<VoiceCloningSupport> {
    try {
        const cloningModels = connection.custom ? await modelsThatClone(connection) : undefined;
        if (cloningModels?.length === 0) return NO_VOICE_CLONING;
        const models = cloningModels ? { cloningModels } : {};
        const json = await getJson(connection, '/audio/consent_phrases');
        if (isConsentAnswer(json)) {
            return {
                supported: true,
                consentRequired: readConsentRequired(json) ?? true,
                consentPhrases: parseConsentPhrases(json),
                ...models,
            };
        }
        if (connection.custom && (await listsClonedVoices(connection))) {
            return { supported: true, consentRequired: false, consentPhrases: [], ...models };
        }
    } catch (error) {
        log.info('Voice cloning is not available on this server', error);
    }
    return NO_VOICE_CLONING;
}

async function postForm(
    connection: OpenAiTtsConnection,
    path: string,
    form: FormData,
): Promise<string> {
    const response = await callServer(
        connection,
        path,
        { method: 'POST', body: form },
        UPLOAD_TIMEOUT_MS,
    );
    const body = await response.text().catch(() => '');
    if (!response.ok) throw new Error(cloneFailureMessage(connection, response.status, body));
    const id = parseCreatedId(parseJsonOrNull(body));
    if (!id) throw new Error(httpFailureMessage(response.status, body));
    return id;
}

/** OpenAI answers 403 to accounts without custom voices, which is not a wrong key. */
function cloneFailureMessage(
    connection: OpenAiTtsConnection,
    status: number,
    body: string,
): string {
    if (status === 404 || status === 405) return TTS_SERVER_ERRORS.cloningUnsupported;
    if (status === 403 && !connection.custom) return TTS_SERVER_ERRORS.cloningNotEnabled;
    return httpFailureMessage(status, body);
}

export async function createClonedVoice(
    connection: OpenAiTtsConnection,
    request: { name: string; language: string; sample: TtsAudioUpload; consent?: TtsAudioUpload },
): Promise<string> {
    const consentId = request.consent
        ? await postForm(
              connection,
              '/audio/voice_consents',
              consentForm({
                  name: request.name,
                  language: request.language,
                  recording: request.consent,
              }),
          )
        : undefined;
    return postForm(
        connection,
        '/audio/voices',
        voiceForm({
            name: request.name,
            sample: request.sample,
            consentId,
            language: connection.custom ? request.language : undefined,
        }),
    );
}

/** A voice the server no longer knows is already gone. */
export async function deleteClonedVoice(
    connection: OpenAiTtsConnection,
    voiceId: string,
): Promise<void> {
    const response = await callServer(connection, `/audio/voices/${encodeURIComponent(voiceId)}`, {
        method: 'DELETE',
    });
    if (response.ok || response.status === 404) return;
    throw new Error(httpFailureMessage(response.status, await response.text().catch(() => '')));
}

export async function listClonedVoices(connection: OpenAiTtsConnection) {
    return parseVoiceList(await getJson(connection, '/audio/voices')).filter((v) => v.isCloned);
}
