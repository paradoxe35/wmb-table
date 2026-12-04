import { useState } from 'react';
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
import { useTranslation } from 'react-i18next';
import type { TtsProviderType, TtsVoice } from '@shared/tts.types';
import { languageLabel, TTS_REFERENCE_VOICES, voiceLanguageCode } from '@shared/tts.types';
import { TTS_CLONE_MAX_UPLOAD_BYTES, type VoiceCloningSupport } from '@shared/openai-tts-server';
import { DeleteBtn } from '@renderer/components/delete-btn';
import { getTtsErrorText } from '@renderer/lib/tts-error';
import { useResolvedUiLanguage } from '@renderer/hooks';
import { Field, Hint } from './tts-shared';
import {
    AudioFilePicker,
    ConsentRecording,
    PROVIDER_AUDIO_ACCEPT,
    SERVER_AUDIO_ACCEPT,
    phraseFor,
    readUpload,
} from './tts-voice-clone-audio';
import TtsReferenceVoices from './tts-reference-voices';

const { Text } = Typography;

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
        <Field label={t('Voix clonées')}>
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
     * OpenAI-style cloning: any voice name, the reader's permission, a 10 MB limit, and a consent
     * recording, optional unless the server asks for it.
     */
    consent?: VoiceCloningSupport;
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
}: VoiceCloneFormProps) {
    const { t } = useTranslation();
    const [name, setName] = useState('');
    const uiLanguage = useResolvedUiLanguage();
    const [pickedLanguage, setPickedLanguage] = useState<string>();
    const language = pickedLanguage ?? followedLanguage(languages, defaultLanguage);
    const [file, setFile] = useState<File | null>(null);
    const [consentClip, setConsentClip] = useState<File | null>(null);
    const [consentChosen, setConsentChosen] = useState(false);
    const withConsent = Boolean(consent?.consentRequired || consentChosen);
    const [permission, setPermission] = useState(false);
    const [cloning, setCloning] = useState(false);
    const [error, setError] = useState<string>();

    const maxBytes = consent ? TTS_CLONE_MAX_UPLOAD_BYTES : undefined;
    const fits = (picked: File | null) => Boolean(picked && (!maxBytes || picked.size <= maxBytes));
    const ready =
        name.trim().length > 0 &&
        fits(file) &&
        (!consent || permission) &&
        (!withConsent || fits(consentClip));

    async function clone() {
        if (!ready || !file) return;
        setCloning(true);
        setError(undefined);
        try {
            const upload = await readUpload(file);
            const consentUpload =
                withConsent && consentClip ? await readUpload(consentClip) : undefined;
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
            setConsentChosen(false);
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
        <ClonePart
            label={t('Votre enregistrement')}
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
                {consent && (
                    <Checkbox
                        id="tts-clone-add-consent"
                        checked={withConsent}
                        disabled={consent.consentRequired}
                        onChange={(event) => {
                            setConsentChosen(event.target.checked);
                            setConsentClip(null);
                        }}
                    >
                        {t('Ajouter un enregistrement du consentement')}
                    </Checkbox>
                )}
                {consent && withConsent && (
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
        </ClonePart>
    );
}

function ClonePart({
    label,
    hint,
    children,
}: {
    label: string;
    hint?: string;
    children: React.ReactNode;
}) {
    return (
        <div style={{ marginTop: 8 }}>
            <Text strong type="secondary" style={{ fontSize: 'var(--fs-rel-2xl)' }}>
                {label}
            </Text>
            {hint && <Hint>{hint}</Hint>}
            <div style={{ marginTop: 4 }}>{children}</div>
        </div>
    );
}

interface VoiceCloningSettingsProps extends VoiceCloneFormProps {
    clonedVoices: TtsVoice[];
    onDelete: (voiceId: string) => void | Promise<void>;
    /** The language the bundled reference voices are cloned in (they speak French). */
    referenceLanguage?: string;
    /** A line under the title, such as which models can speak with a cloned voice. */
    note?: string;
}

/**
 * The cloning part of "Paramètres avancés", the same on every provider: one section with the
 * provided voices and the reader's own recording, then the cloned voices. A provided voice has no
 * consent recording, so a server that asks for one can only clone from a recording.
 */
export function VoiceCloningSettings({
    clonedVoices,
    onDelete,
    referenceLanguage,
    note,
    ...form
}: VoiceCloningSettingsProps) {
    const { t } = useTranslation();
    const consentReason = form.consent?.consentRequired
        ? t(
              "Le clonage demande l'enregistrement du consentement de la personne : utilisez le formulaire ci-dessous.",
          )
        : undefined;
    return (
        <>
            <Field
                label={t('Cloner une voix')}
                hint={t(
                    "Créez une voix à partir d'une voix fournie ou de votre propre enregistrement.",
                )}
            >
                {note && <Hint>{note}</Hint>}
                {TTS_REFERENCE_VOICES.length > 0 && (
                    <ClonePart label={t('Voix fournies')}>
                        <TtsReferenceVoices
                            providerType={form.providerType}
                            clonedVoices={clonedVoices}
                            onVoiceCloned={form.onCloned}
                            cloneLanguage={referenceLanguage}
                            disabledReason={consentReason}
                        />
                    </ClonePart>
                )}
                <VoiceCloneForm {...form} />
            </Field>
            {clonedVoices.length > 0 && (
                <>
                    <Divider style={{ margin: '4px 0' }} />
                    <ClonedVoicesList voices={clonedVoices} onDelete={onDelete} />
                </>
            )}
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
