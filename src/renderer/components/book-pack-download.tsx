import type { SyntheticEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Progress, Tag, Typography } from 'antd';
import { CloudDownloadOutlined, InfoCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import type { BookPackInfo } from '@shared/books.types';
import { useBooksStore } from '@renderer/stores';
import { formatBytes } from '@renderer/views/options/settings/tts-shared';

type DownloadablePack = Pick<BookPackInfo, 'languageCode' | 'fileSize'>;

/** Lets a click on the button inside a clickable book row leave the row alone. */
function stopRowActivation(event: SyntheticEvent): void {
    event.stopPropagation();
}

/** Downloads a book text pack. One pack serves every book in its language. */
export default function BookPackDownload({
    pack,
    size = 'small',
}: {
    pack: DownloadablePack;
    size?: 'small' | 'middle';
}) {
    const { t } = useTranslation();
    const status = useBooksStore((s) => s.packStatus[pack.languageCode]);
    const installPack = useBooksStore((s) => s.installPack);
    const start = () => void installPack(pack.languageCode);
    const sizeLabel = pack.fileSize > 0 ? formatBytes(pack.fileSize, t) : null;

    if (status?.state === 'downloading') {
        return (
            <div
                className="book-pack-download book-pack-download--progress"
                role="status"
                onClick={stopRowActivation}
                onKeyDown={stopRowActivation}
            >
                <Progress
                    percent={Math.round(status.percentage)}
                    size="small"
                    status="active"
                    aria-label={t('Téléchargement du texte')}
                />
            </div>
        );
    }

    if (status?.state === 'failed') {
        return (
            <div
                className="book-pack-download book-pack-download--failed"
                onClick={stopRowActivation}
                onKeyDown={stopRowActivation}
            >
                <Typography.Text type="danger" className="book-pack-download__error">
                    {t('Le téléchargement a échoué.')}
                </Typography.Text>
                <Button size={size} icon={<ReloadOutlined />} onClick={start} title={status.error}>
                    {t('Réessayer')}
                </Button>
            </div>
        );
    }

    return (
        <div className="book-pack-download">
            <Button
                size={size}
                type="dashed"
                icon={<CloudDownloadOutlined />}
                onClick={start}
                title={t('Télécharger le texte')}
            >
                {sizeLabel
                    ? t('Texte seul · {{size}}', { size: sizeLabel })
                    : t('Télécharger le texte')}
            </Button>
        </div>
    );
}

/**
 * One quiet line above the book list when an installed pack has a newer version: both books share
 * the pack, so the update is offered once, not on every book.
 */
export function BookPackUpdateNotice({
    pack,
    languageLabel,
    showLanguage = false,
}: {
    pack: DownloadablePack;
    /** Named when it is not obvious which pack is meant (a fallback language, or several packs). */
    languageLabel?: string;
    showLanguage?: boolean;
}) {
    const { t } = useTranslation();
    const status = useBooksStore((s) => s.packStatus[pack.languageCode]);
    const installPack = useBooksStore((s) => s.installPack);
    const start = () => void installPack(pack.languageCode);
    const sizeLabel = pack.fileSize > 0 ? formatBytes(pack.fileSize, t) : null;

    if (status?.state === 'downloading') {
        return (
            <div className="book-pack-update" role="status">
                <span className="book-pack-update__text">
                    <span className="book-pack-update__label">{t('Mise à jour du texte…')}</span>
                </span>
                <Progress
                    className="book-pack-update__progress"
                    percent={Math.round(status.percentage)}
                    size="small"
                    showInfo={false}
                    aria-label={t('Mise à jour du texte…')}
                />
            </div>
        );
    }

    const failed = status?.state === 'failed';
    const label = failed ? t('La mise à jour a échoué.') : t('Nouvelle version');
    const description = failed
        ? label
        : languageLabel
          ? t('Nouvelle version du texte ({{language}})', { language: languageLabel })
          : t('Nouvelle version du texte');
    return (
        <div className="book-pack-update">
            <span className="book-pack-update__text" title={description}>
                {!failed && <InfoCircleOutlined />}
                {failed ? (
                    <Typography.Text type="danger" className="book-pack-update__label">
                        {label}
                    </Typography.Text>
                ) : (
                    <span className="book-pack-update__label">{label}</span>
                )}
                {!failed && showLanguage && (
                    <Tag className="book-language-badge" bordered={false}>
                        {pack.languageCode.toUpperCase()}
                    </Tag>
                )}
            </span>
            <Button
                size="small"
                className="book-pack-update__button"
                icon={<ReloadOutlined />}
                onClick={start}
                title={failed ? status.error : (sizeLabel ?? undefined)}
            >
                {failed ? t('Réessayer') : t('Mettre à jour')}
            </Button>
        </div>
    );
}
