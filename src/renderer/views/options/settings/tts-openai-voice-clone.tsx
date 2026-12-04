import { useRef, useState } from 'react';
import {
    Alert,
    Button,
    Checkbox,
    Input,
    message,
    Modal,
    Select,
    Space,
    Tag,
    Typography,
} from 'antd';
import { PlusOutlined, UploadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import {
    LANG_LABELS_NATIVE,
    languageLabel,
    voiceLanguageCode,
    type TtsAudioUpload,
    type TtsVoice,
} from '@shared/tts.types';
import {
    TTS_CLONE_MAX_UPLOAD_BYTES,
    type ConsentPhrase,
    type VoiceCloningSupport,
} from '@shared/openai-tts-server';
import { useResolvedUiLanguage } from '@renderer/hooks';
import { DeleteBtn } from '@renderer/components/delete-btn';
import { getTtsErrorText } from '@renderer/lib/tts-error';
import { Field, Hint, useSettingsSpeechLanguage } from './tts-shared';

const { Text, Paragraph } = Typography;

const AUDIO_ACCEPT =
    '.wav,.mp3,.m4a,.ogg,.webm,audio/wav,audio/mpeg,audio/mp4,audio/ogg,audio/webm';
const MAX_UPLOAD_BYTES = TTS_CLONE_MAX_UPLOAD_BYTES;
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
    onPick,
}: {
    id: string;
    file: File | null;
    onPick: (file: File | null) => void;
}) {
    const { t } = useTranslation();
    const inputRef = useRef<HTMLInputElement>(null);
    const tooBig = Boolean(file && file.size > MAX_UPLOAD_BYTES);

    return (
        <>
            <Button icon={<UploadOutlined />} onClick={() => inputRef.current?.click()}>
                {file ? file.name : t('Choisir un fichier audio')}
            </Button>
            <input
                ref={inputRef}
                id={id}
                data-testid={id}
                type="file"
                accept={AUDIO_ACCEPT}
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

type OpenAiProviderType = 'openai' | 'openai-compatible';

interface AddClonedVoiceModalProps {
    provider: OpenAiProviderType;
    open: boolean;
    support: VoiceCloningSupport;
    onClose: () => void;
    onCreated: (voice: TtsVoice) => void;
}

export function AddClonedVoiceModal({
    provider,
    open,
    support,
    onClose,
    onCreated,
}: AddClonedVoiceModalProps) {
    const { t } = useTranslation();
    const uiLanguage = useResolvedUiLanguage();
    const speechLanguage = useSettingsSpeechLanguage();
    const [name, setName] = useState('');
    const [language, setLanguage] = useState(voiceLanguageCode(speechLanguage));
    const [sample, setSample] = useState<File | null>(null);
    const [consentClip, setConsentClip] = useState<File | null>(null);
    const [permission, setPermission] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string>();

    const phrase = phraseFor(support.consentPhrases, language);
    const fits = (file: File | null) => Boolean(file && file.size <= MAX_UPLOAD_BYTES);
    const ready =
        name.trim().length > 0 &&
        fits(sample) &&
        (!support.consentRequired || fits(consentClip)) &&
        permission;

    function reset() {
        setName('');
        setSample(null);
        setConsentClip(null);
        setPermission(false);
        setError(undefined);
    }

    async function create() {
        if (!ready || !sample) return;
        setSaving(true);
        setError(undefined);
        try {
            const upload = await readUpload(sample);
            const consent =
                support.consentRequired && consentClip ? await readUpload(consentClip) : undefined;
            const { voiceId } = await window.api.tts.cloneVoice(provider, {
                name: name.trim(),
                language,
                audioBase64: upload.audioBase64,
                sample: { mimeType: upload.mimeType, fileName: upload.fileName },
                consent,
            });
            message.success(t('Voix clonée avec succès'));
            onCreated({
                id: voiceId,
                name: name.trim(),
                languageCodes: [language],
                isCloned: true,
            });
            reset();
            onClose();
        } catch (err) {
            setError(getTtsErrorText(t, err, 'La connexion a échoué.'));
        } finally {
            setSaving(false);
        }
    }

    return (
        <Modal
            open={open}
            title={t('Ajouter une voix clonée')}
            okText={t('Créer la voix')}
            cancelText={t('Annuler')}
            okButtonProps={{ disabled: !ready, loading: saving }}
            onOk={() => void create()}
            onCancel={() => {
                reset();
                onClose();
            }}
            destroyOnHidden
        >
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
                <Field label={t('Nom de la voix')}>
                    <Input
                        id="tts-clone-name"
                        value={name}
                        maxLength={40}
                        placeholder={t('Par exemple : Voix de Papa')}
                        onChange={(event) => setName(event.target.value)}
                    />
                </Field>
                <Field label={t('Langue de la voix')}>
                    <Select
                        id="tts-clone-language"
                        style={{ width: '100%' }}
                        showSearch={{ optionFilterProp: 'label' }}
                        value={language}
                        onChange={setLanguage}
                        options={Object.keys(LANG_LABELS_NATIVE).map((code) => ({
                            label: languageLabel(code, uiLanguage),
                            value: code,
                        }))}
                    />
                </Field>
                <Field
                    label={t('Extrait de la voix')}
                    hint={t(
                        'Un enregistrement clair de 10 à 20 secondes, une seule personne qui parle (WAV, MP3, M4A, OGG ou WebM).',
                    )}
                >
                    <AudioFilePicker id="tts-clone-sample" file={sample} onPick={setSample} />
                </Field>
                {support.consentRequired && (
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
                            file={consentClip}
                            onPick={setConsentClip}
                        />
                    </Field>
                )}
                <Checkbox
                    id="tts-clone-permission"
                    checked={permission}
                    onChange={(event) => setPermission(event.target.checked)}
                >
                    {t("J'ai l'autorisation de cette personne pour cloner sa voix.")}
                </Checkbox>
                {error && <Alert type="error" showIcon role="alert" title={error} />}
            </Space>
        </Modal>
    );
}

interface ClonedVoicesSectionProps {
    provider: OpenAiProviderType;
    support: VoiceCloningSupport;
    voices: TtsVoice[];
    onCreated: (voice: TtsVoice) => void;
    onDelete: (voiceId: string) => Promise<void>;
}

/** Shown only when the server can clone voices. */
export default function ClonedVoicesSection({
    provider,
    support,
    voices,
    onCreated,
    onDelete,
}: ClonedVoicesSectionProps) {
    const { t } = useTranslation();
    const [adding, setAdding] = useState(false);
    const [deleting, setDeleting] = useState<string>();

    if (!support.supported) return null;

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
            <div className="tts-openai-cloned-voices">
                {voices.map((voice) => (
                    <div
                        key={voice.id}
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '4px 0',
                        }}
                    >
                        <Text style={{ fontSize: 'var(--fs-rel-3xl)' }}>
                            {voice.name}{' '}
                            <Text type="secondary" style={{ fontSize: 'var(--fs-rel-lg)' }}>
                                {voice.id}
                            </Text>
                        </Text>
                        <DeleteBtn
                            confirm={() => void remove(voice.id)}
                            loading={deleting === voice.id}
                        />
                    </div>
                ))}
            </div>
            <Button icon={<PlusOutlined />} onClick={() => setAdding(true)}>
                {t('Ajouter une voix clonée')}
            </Button>
            <AddClonedVoiceModal
                provider={provider}
                open={adding}
                support={support}
                onClose={() => setAdding(false)}
                onCreated={onCreated}
            />
        </Field>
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
