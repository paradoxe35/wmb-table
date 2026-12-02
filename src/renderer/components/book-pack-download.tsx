import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Button, Tag, Tooltip } from 'antd';
import {
    CheckCircleFilled,
    CloudDownloadOutlined,
    ExclamationCircleFilled,
    SyncOutlined,
} from '@ant-design/icons';
import type { BookPackInfo } from '@shared/books.types';
import { getLanguageDisplayName } from '@shared/tts.types';
import { useBooksStore, type BookPackStatus } from '@renderer/stores/books.store';
import { formatBytes } from '@renderer/views/options/settings/tts-shared';

export type DownloadablePack = Pick<BookPackInfo, 'languageCode' | 'fileSize'>;
export type BookPackNoticeKind = 'download' | 'update';
export type BookPackPhase = 'idle' | 'preparing' | 'downloading' | 'installing' | 'failed' | 'done';

const ATTENTION_DURATION_MS = 1200;

function resolveBookPackPhase(status: BookPackStatus | undefined): BookPackPhase {
    if (!status) return 'idle';
    if (status.state === 'failed') return 'failed';
    if (status.percentage <= 0) return 'preparing';
    return status.percentage >= 100 ? 'installing' : 'downloading';
}

const isBusy = (phase: BookPackPhase) =>
    phase === 'preparing' || phase === 'downloading' || phase === 'installing';

function useBookPackDownload(languageCode: string) {
    const status = useBooksStore((s) => s.packStatus[languageCode]);
    const installPack = useBooksStore((s) => s.installPack);
    return {
        phase: resolveBookPackPhase(status),
        percentage: status?.state === 'downloading' ? status.percentage : 0,
        error: status?.state === 'failed' ? status.error : undefined,
        start: () => void installPack(languageCode),
    };
}

function describeProgress(
    t: TFunction,
    phase: BookPackPhase,
    percentage: number,
    fileSize: number,
): string {
    if (phase === 'preparing') return t('Préparation…');
    if (phase === 'installing') return t('Installation…');
    if (fileSize <= 0) return t('{{percent}} %', { percent: Math.round(percentage) });
    return t('{{done}} sur {{total}}', {
        done: formatBytes(Math.round((fileSize * percentage) / 100), t),
        total: formatBytes(fileSize, t),
    });
}

/** A bar that only fills once bytes arrive: before that, and while unpacking, it just moves. */
function BookPackProgress({
    pack,
    phase,
    percentage,
    label,
}: {
    pack: DownloadablePack;
    phase: BookPackPhase;
    percentage: number;
    label: string;
}) {
    const { t } = useTranslation();
    const caption = describeProgress(t, phase, percentage, pack.fileSize);
    const determinate = phase === 'downloading';
    const value = Math.round(percentage);

    return (
        <div className="book-pack-progress">
            <div className="book-pack-progress__caption" aria-hidden="true">
                {caption}
            </div>
            <div
                className={`book-pack-progress__track${determinate ? '' : ' book-pack-progress__track--indeterminate'}`}
                role="progressbar"
                aria-label={label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={determinate ? value : undefined}
                aria-valuetext={caption}
            >
                <div
                    className="book-pack-progress__fill"
                    style={determinate ? { width: `${value}%` } : undefined}
                />
            </div>
        </div>
    );
}

interface NoticeTexts {
    title: string;
    detail?: string;
    action?: string;
}

function noticeTexts(
    t: TFunction,
    kind: BookPackNoticeKind,
    phase: BookPackPhase,
    sizeLabel: string | null,
): NoticeTexts {
    const download = kind === 'download';
    switch (phase) {
        case 'failed':
            return {
                title: download ? t('Le téléchargement a échoué.') : t('La mise à jour a échoué.'),
                detail: download
                    ? t('Vérifiez votre connexion Internet, puis réessayez.')
                    : t('Le texte actuel reste utilisable.'),
                action: t('Réessayer'),
            };
        case 'done':
            return {
                title: download
                    ? t('Le texte des livres est prêt')
                    : t('Texte des livres mis à jour'),
            };
        case 'idle':
            return {
                title: download
                    ? t('Le texte des livres n’est pas encore téléchargé')
                    : t('Nouvelle version du texte'),
                detail: sizeLabel ?? undefined,
                action: download ? t('Télécharger') : t('Mettre à jour'),
            };
        default:
            return {
                title: download ? t('Téléchargement du texte…') : t('Mise à jour du texte…'),
            };
    }
}

const NOTICE_ICONS: Record<BookPackNoticeKind, ReactNode> = {
    download: <CloudDownloadOutlined />,
    update: <SyncOutlined />,
};

function noticeIcon(kind: BookPackNoticeKind, phase: BookPackPhase): ReactNode {
    if (phase === 'failed') return <ExclamationCircleFilled />;
    if (phase === 'done') return <CheckCircleFilled />;
    return NOTICE_ICONS[kind];
}

/**
 * The one place a book text pack is downloaded or updated: a pack serves every book of its
 * language, so the books themselves carry no button.
 */
export function BookPackNotice({
    pack,
    kind,
    showLanguage = false,
    finished = false,
    attention = 0,
}: {
    pack: DownloadablePack;
    kind: BookPackNoticeKind;
    /** Names the pack's language when it is not obvious (a fallback language, or several packs). */
    showLanguage?: boolean;
    /** Shown briefly once the pack is installed. */
    finished?: boolean;
    /** Changes each time the notice should catch the eye, e.g. after a click on a book it blocks. */
    attention?: number;
}) {
    const { t } = useTranslation();
    const { phase: livePhase, percentage, error, start } = useBookPackDownload(pack.languageCode);
    const phase = finished ? 'done' : livePhase;
    const sizeLabel = pack.fileSize > 0 ? formatBytes(pack.fileSize, t) : null;
    const texts = noticeTexts(t, kind, phase, sizeLabel);
    const actionRef = useRef<HTMLButtonElement>(null);
    const [flashing, setFlashing] = useState(false);

    useEffect(() => {
        if (attention === 0) return;
        actionRef.current?.focus();
        setFlashing(true);
        const id = window.setTimeout(() => setFlashing(false), ATTENTION_DURATION_MS);
        return () => window.clearTimeout(id);
    }, [attention]);

    const className = [
        'book-pack-notice',
        `book-pack-notice--${kind}`,
        `book-pack-notice--${phase}`,
        flashing && 'book-pack-notice--attention',
    ]
        .filter(Boolean)
        .join(' ');

    return (
        <div className={className} data-pack-language={pack.languageCode}>
            <span className="book-pack-notice__icon" aria-hidden="true">
                {noticeIcon(kind, phase)}
            </span>
            <div className="book-pack-notice__body">
                <div className="book-pack-notice__title" role="status">
                    {error ? (
                        <Tooltip title={error} trigger={['hover', 'focus']}>
                            <span tabIndex={0} className="book-pack-notice__error">
                                {texts.title}
                            </span>
                        </Tooltip>
                    ) : (
                        texts.title
                    )}
                    {showLanguage && (
                        <Tooltip title={getLanguageDisplayName(pack.languageCode)}>
                            <Tag className="book-language-badge" bordered={false}>
                                {pack.languageCode.toUpperCase()}
                            </Tag>
                        </Tooltip>
                    )}
                </div>
                {isBusy(phase) ? (
                    <BookPackProgress
                        pack={pack}
                        phase={phase}
                        percentage={percentage}
                        label={texts.title}
                    />
                ) : (
                    (texts.detail || texts.action) && (
                        <div className="book-pack-notice__footer">
                            <span className="book-pack-notice__detail">{texts.detail}</span>
                            {texts.action && (
                                <Button
                                    ref={actionRef}
                                    size="small"
                                    type={kind === 'download' ? 'primary' : 'default'}
                                    className="book-pack-notice__action"
                                    onClick={start}
                                >
                                    {texts.action}
                                </Button>
                            )}
                        </div>
                    )
                )}
            </div>
        </div>
    );
}

/** The download offered where a chapter cannot be shown because its text is missing. */
export function BookPackDownloadAction({ pack }: { pack: DownloadablePack }) {
    const { t } = useTranslation();
    const { phase, percentage, error, start } = useBookPackDownload(pack.languageCode);
    const sizeLabel = pack.fileSize > 0 ? formatBytes(pack.fileSize, t) : null;

    if (isBusy(phase)) {
        return (
            <div className="book-pack-download-action" role="status">
                <BookPackProgress
                    pack={pack}
                    phase={phase}
                    percentage={percentage}
                    label={t('Téléchargement du texte…')}
                />
            </div>
        );
    }

    return (
        <div className="book-pack-download-action" role="status">
            {phase === 'failed' && (
                <Tooltip title={error} trigger={['hover', 'focus']}>
                    <span tabIndex={0} className="book-pack-download-action__error">
                        <ExclamationCircleFilled /> {t('Le téléchargement a échoué.')}
                    </span>
                </Tooltip>
            )}
            <Button type="primary" icon={<CloudDownloadOutlined />} onClick={start}>
                {phase === 'failed'
                    ? t('Réessayer')
                    : sizeLabel
                      ? t('Télécharger ({{size}})', { size: sizeLabel })
                      : t('Télécharger')}
            </Button>
        </div>
    );
}
