import { useRef } from 'react';
import { Button, Typography } from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { voiceLanguageCode, type TtsAudioUpload } from '@shared/tts.types';
import { TTS_CLONE_MAX_UPLOAD_BYTES, type ConsentPhrase } from '@shared/openai-tts-server';
import { Field, Hint } from './tts-shared';

/** The audio a voice is cloned from: the sample, and the consent recording a server may ask for. */

const { Text, Paragraph } = Typography;

export const SERVER_AUDIO_ACCEPT =
    '.wav,.mp3,.m4a,.ogg,.webm,audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm';
/** ElevenLabs and Cartesia: the types main names the upload with. */
export const PROVIDER_AUDIO_ACCEPT = '.wav,.mp3,.m4a,audio/wav,audio/mpeg,audio/mp4';
const TYPES_BY_EXTENSION: Record<string, string> = {
    wav: 'audio/wav',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    webm: 'audio/webm',
};

export function readUpload(file: File): Promise<TtsAudioUpload> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error);
        reader.onload = () => {
            const dataUrl = String(reader.result);
            const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
            resolve({
                audioBase64: dataUrl.slice(dataUrl.indexOf(',') + 1),
                mimeType: file.type || TYPES_BY_EXTENSION[extension] || 'application/octet-stream',
                fileName: file.name,
            });
        };
        reader.readAsDataURL(file);
    });
}

export function phraseFor(phrases: ConsentPhrase[], language: string): ConsentPhrase | undefined {
    const code = voiceLanguageCode(language);
    return (
        phrases.find((phrase) => phrase.language && voiceLanguageCode(phrase.language) === code) ??
        phrases[0]
    );
}

export function AudioFilePicker({
    id,
    file,
    maxBytes,
    accept = SERVER_AUDIO_ACCEPT,
    onPick,
}: {
    id: string;
    file: File | null;
    maxBytes?: number;
    accept?: string;
    onPick: (file: File | null) => void;
}) {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const tooBig = Boolean(file && maxBytes && file.size > maxBytes);

    return (
        <>
            <Button
                size="small"
                icon={<UploadOutlined />}
                onClick={() => inputRef.current?.click()}
            >
                {file ? file.name : t('Choisir un fichier audio')}
            </Button>
            <input
                ref={inputRef}
                id={id}
                data-testid={id}
                type="file"
                accept={accept}
                style={{ display: 'none' }}
                onChange={(event) => onPick(event.target.files?.[0] ?? null)}
            />
            {tooBig && (
                <Text type="danger" style={{ display: 'block', fontSize: 'var(--fs-rel-lg)' }}>
                    {t('Le fichier dépasse 10 Mo.')}
                </Text>
            )}
        </>
    );
}

export function ConsentRecording({
    phrase,
    file,
    onPick,
}: {
    phrase?: ConsentPhrase;
    file: File | null;
    onPick: (file: File | null) => void;
}) {
    const { t } = useTranslation();
    return (
        <Field
            label={t('Enregistrement du consentement')}
            hint={t(
                'Le serveur demande que la personne lise cette phrase à voix haute pour donner son accord.',
            )}
        >
            {phrase ? (
                <Paragraph
                    className="tts-clone-consent-phrase"
                    style={{ margin: '4px 0 8px' }}
                    copyable={{ text: phrase.text }}
                >
                    <blockquote style={{ margin: 0 }}>{phrase.text}</blockquote>
                </Paragraph>
            ) : (
                <Hint>
                    {t(
                        'Le serveur ne donne pas de phrase : enregistrez la personne qui dit autoriser la création de sa voix.',
                    )}
                </Hint>
            )}
            <AudioFilePicker
                id="tts-clone-consent"
                file={file}
                maxBytes={TTS_CLONE_MAX_UPLOAD_BYTES}
                onPick={onPick}
            />
        </Field>
    );
}
