import { useRef, useState } from 'react';
import {
    Alert,
    Button,
    Checkbox,
    Divider,
    Input,
    message,
    Select,
    Space,
    Tag,
    Typography,
} from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { TtsAudioUpload, TtsProviderType, TtsVoice } from '@shared/tts.types';
import { languageLabel, voiceLanguageCode } from '@shared/tts.types';
import {
    TTS_CLONE_MAX_UPLOAD_BYTES,
    type ConsentPhrase,
    type VoiceCloningSupport,
} from '@shared/openai-tts-server';
import { DeleteBtn } from '@renderer/components/delete-btn';
import { getTtsErrorText } from '@renderer/lib/tts-error';
import { useResolvedUiLanguage } from '@renderer/hooks';
import { Field, Hint } from './tts-shared';
import TtsReferenceVoices from './tts-reference-voices';

const { Text, Paragraph } = Typography;

const SERVER_AUDIO_ACCEPT =
    '.wav,.mp3,.m4a,.ogg,.webm,audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm';
/** ElevenLabs and Cartesia: the types main names the upload with. */
const PROVIDER_AUDIO_ACCEPT = '.wav,.mp3,.m4a,audio/wav,audio/mpeg,audio/mp4';
const TYPES_BY_EXTENSION: Record<string, string> = {
    wav: 'audio/wav',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    ogg: 'audio/ogg',
    webm: 'audio/webm',
};

function readUpload(file: File): Promise<TtsAudioUpload> {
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

function phraseFor(phrases: ConsentPhrase[], language: string): ConsentPhrase | undefined {
    const code = voiceLanguageCode(language);
    return (
        phrases.find((phrase) => phrase.language && voiceLanguageCode(phrase.language) === code) ??
        phrases[0]
    );
}

function AudioFilePicker({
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

function ConsentRecording({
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
                    copyable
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

interface ClonedVoicesListProps {
    voices: TtsVoice[];
    onDelete: (voiceId: string) => void | Promise<void>;
}

export function ClonedVoicesList({ voices, onDelete }: ClonedVoicesListProps) {
    const { t } = useTranslation();
    const [deleting, setDeleting] = useState<string>();
    if (voices.length === 0) {
        return null;
    }

    async function remove(voiceId: string) {
        setDeleting(voiceId);
        try {
            await onDelete(voiceId);
        } catch (err) {
            message.error(getTtsErrorText(t, err, 'La connexion a échoué.'));
        } finally {
            setDeleting(undefined);
        }
    }

    return (
        <Field label={t('Voix clonées')} hint={t('Vos voix personnalisées.')}>
            <div className="tts-cloned-voices">
                {voices.map((v) => (
                    <div
                        key={v.id}
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '4px 0',
                        }}
                    >
                        <Text style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                            {v.name}
                            {v.name !== v.id && (
                                <Text
                                    type="secondary"
                                    style={{ fontSize: 'var(--fs-rel-lg)', marginInlineStart: 6 }}
                                >
                                    {v.id}
                                </Text>
                            )}
                        </Text>
                        <DeleteBtn confirm={() => void remove(v.id)} loading={deleting === v.id} />
                    </div>
                ))}
            </div>
        </Field>
    );
}

interface VoiceCloneFormProps {
    providerType: TtsProviderType;
    onCloned: (voiceId: string, voice: TtsVoice) => void;
    /** When provided, shows a language selector with these language codes. */
    languages?: string[];
    defaultLanguage?: string;
    /**
     * OpenAI-style cloning: any voice name, the reader's permission, a 10 MB limit, and the
     * consent recording when the server asks for it.
     */
    consent?: VoiceCloningSupport;
    /** A line under the title, such as which models can speak with a cloned voice. */
    note?: string;
}

/** The reading language while the reader has not picked one, if the form offers it. */
function followedLanguage(languages: string[] | undefined, speech: string | undefined): string {
    const code = speech ? voiceLanguageCode(speech) : undefined;
    if (!languages) return code ?? '';
    if (code && languages.includes(code)) return code;
    return languages[1] ?? languages[0] ?? '';
}

export function VoiceCloneForm({
    providerType,
    onCloned,
    languages,
    defaultLanguage,
    consent,
    note,
}: VoiceCloneFormProps) {
    const { t } = useTranslation();
    const [name, setName] = useState('');
    const uiLanguage = useResolvedUiLanguage();
    const [pickedLanguage, setPickedLanguage] = useState<string>();
    const language = pickedLanguage ?? followedLanguage(languages, defaultLanguage);
    const [file, setFile] = useState<File | null>(null);
    const [consentClip, setConsentClip] = useState<File | null>(null);
    const [permission, setPermission] = useState(false);
    const [cloning, setCloning] = useState(false);
    const [error, setError] = useState<string>();

    const maxBytes = consent ? TTS_CLONE_MAX_UPLOAD_BYTES : undefined;
    const fits = (picked: File | null) => Boolean(picked && (!maxBytes || picked.size <= maxBytes));
    const ready =
        name.trim().length > 0 &&
        fits(file) &&
        (!consent || permission) &&
        (!consent?.consentRequired || fits(consentClip));

    async function clone() {
        if (!ready || !file) return;
        setCloning(true);
        setError(undefined);
        try {
            const upload = await readUpload(file);
            const consentUpload =
                consent?.consentRequired && consentClip ? await readUpload(consentClip) : undefined;
            const voiceName = name.trim();
            const result = await window.api.tts.cloneVoice(providerType, {
                name: voiceName,
                audioBase64: upload.audioBase64,
                ...(language ? { language } : {}),
                sample: { mimeType: upload.mimeType, fileName: upload.fileName },
                ...(consentUpload ? { consent: consentUpload } : {}),
            });
            message.success(t('Voix clonée avec succès'));
            setName('');
            setFile(null);
            setConsentClip(null);
            setPermission(false);
            onCloned(result.voiceId, {
                id: result.voiceId,
                name: voiceName,
                languageCodes: language ? [language] : [],
                isCloned: true,
            });
        } catch (err) {
            setError(getTtsErrorText(t, err, 'La connexion a échoué.'));
        } finally {
            setCloning(false);
        }
    }

    return (
        <Field
            label={t('Cloner une voix')}
            hint={
                consent
                    ? t(
                          'Un enregistrement clair de 10 à 20 secondes, une seule personne qui parle (WAV, MP3, M4A, OGG ou WebM).',
                      )
                    : t(
                          'Enregistrez un audio WAV ou MP3 de 10 à 60 secondes pour créer votre propre voix.',
                      )
            }
        >
            <Space
                className="tts-voice-clone-form"
                orientation="vertical"
                size="small"
                style={{ width: '100%' }}
            >
                {note && <Hint>{note}</Hint>}
                <div style={{ display: 'flex', gap: 8 }}>
                    <Input
                        id="tts-clone-name"
                        placeholder={t('Nom de la voix (ex: MaVoix)')}
                        size="small"
                        value={name}
                        maxLength={consent ? 40 : 16}
                        style={{ flex: 1 }}
                        onChange={(e) => {
                            const typed = e.target.value;
                            setName(consent ? typed : typed.replace(/[^a-zA-Z0-9_]/g, ''));
                        }}
                    />
                    {languages && (
                        <Select
                            id="tts-clone-language"
                            style={{ flex: 1 }}
                            size="small"
                            value={language}
                            showSearch={{ optionFilterProp: 'label' }}
                            placeholder={t('Langue de la voix')}
                            onChange={setPickedLanguage}
                            options={languages.map((code) => ({
                                label: languageLabel(code, uiLanguage),
                                value: code,
                            }))}
                        />
                    )}
                </div>
                <AudioFilePicker
                    id="tts-clone-sample"
                    file={file}
                    maxBytes={maxBytes}
                    accept={consent ? SERVER_AUDIO_ACCEPT : PROVIDER_AUDIO_ACCEPT}
                    onPick={setFile}
                />
                {consent?.consentRequired && (
                    <ConsentRecording
                        phrase={phraseFor(consent.consentPhrases, language)}
                        file={consentClip}
                        onPick={setConsentClip}
                    />
                )}
                {consent && (
                    <Checkbox
                        id="tts-clone-permission"
                        checked={permission}
                        onChange={(event) => setPermission(event.target.checked)}
                    >
                        {t("J'ai l'autorisation de cette personne pour cloner sa voix.")}
                    </Checkbox>
                )}
                {error && <Alert type="error" showIcon role="alert" title={error} />}
                <Button
                    type="primary"
                    size="small"
                    disabled={!ready || cloning}
                    loading={cloning}
                    onClick={() => void clone()}
                >
                    {t('Cloner')}
                </Button>
            </Space>
        </Field>
    );
}

interface VoiceCloningSettingsProps extends VoiceCloneFormProps {
    clonedVoices: TtsVoice[];
    onDelete: (voiceId: string) => void | Promise<void>;
    /** The language the bundled reference voices are cloned in (they speak French). */
    referenceLanguage?: string;
}

/**
 * The cloning part of "Paramètres avancés", the same on every provider: the bundled reference
 * voices, the cloned voices, then the form. A reference voice has no consent recording, so a
 * server that asks for one can only clone through the form.
 */
export function VoiceCloningSettings({
    clonedVoices,
    onDelete,
    referenceLanguage,
    ...form
}: VoiceCloningSettingsProps) {
    const { t } = useTranslation();
    const consentReason = form.consent?.consentRequired
        ? t(
              "Ce serveur demande l'enregistrement du consentement de la personne : utilisez le formulaire ci-dessous.",
          )
        : undefined;
    return (
        <>
            <TtsReferenceVoices
                providerType={form.providerType}
                clonedVoices={clonedVoices}
                onVoiceCloned={form.onCloned}
                cloneLanguage={referenceLanguage}
                disabledReason={consentReason}
            />
            {clonedVoices.length > 0 && (
                <>
                    <Divider style={{ margin: '4px 0' }} />
                    <ClonedVoicesList voices={clonedVoices} onDelete={onDelete} />
                </>
            )}
            <Divider style={{ margin: '4px 0' }} />
            <VoiceCloneForm {...form} />
            <Divider style={{ margin: '4px 0' }} />
        </>
    );
}

export function ClonedTag() {
    const { t } = useTranslation();
    return (
        <Tag color="purple" style={{ marginInlineStart: 6 }}>
            {t('Clonée')}
        </Tag>
    );
}
