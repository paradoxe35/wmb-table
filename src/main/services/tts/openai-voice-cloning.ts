import log from 'electron-log';
import {
    NO_VOICE_CLONING,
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

async function listsTypedVoices(connection: OpenAiTtsConnection): Promise<boolean> {
    const json = await getJson(connection, '/audio/voices');
    return listItems(json, 'voices', 'data').some((item) => stringField(item, 'type'));
}

/**
 * OpenAI offers cloning to some accounts only, so the clone controls show only when the server
 * answers. A server that lists typed voices without consent phrases clones without consent.
 */
export async function fetchVoiceCloningSupport(
    connection: OpenAiTtsConnection,
): Promise<VoiceCloningSupport> {
    try {
        const json = await getJson(connection, '/audio/consent_phrases');
        if (json !== null) {
            return {
                supported: true,
                consentRequired: readConsentRequired(json) ?? true,
                consentPhrases: parseConsentPhrases(json),
            };
        }
        if (connection.custom && (await listsTypedVoices(connection))) {
            return { supported: true, consentRequired: false, consentPhrases: [] };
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
    if (!response.ok) throw new Error(httpFailureMessage(response.status, body));
    let id: string | undefined;
    try {
        id = parseCreatedId(JSON.parse(body));
    } catch {
        id = undefined;
    }
    if (!id) throw new Error(httpFailureMessage(response.status, body));
    return id;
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
