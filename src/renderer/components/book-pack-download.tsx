import { useTranslation } from 'react-i18next';
import { Button, Progress, Typography } from 'antd';
import { CloudDownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import type { BookPackInfo } from '@shared/books.types';
import { useBooksStore } from '@renderer/stores';
import { formatBytes } from '@renderer/views/options/settings/tts-shared';

/** Downloads a book text pack. One pack serves every book in its language. */
export default function BookPackDownload({
    pack,
    size = 'small',
}: {
    pack: Pick<BookPackInfo, 'languageCode' | 'fileSize'>;
    size?: 'small' | 'middle';
}) {
    const { t } = useTranslation();
    const status = useBooksStore((s) => s.packStatus[pack.languageCode]);
    const installPack = useBooksStore((s) => s.installPack);
    const start = () => void installPack(pack.languageCode);
    const sizeLabel = pack.fileSize > 0 ? formatBytes(pack.fileSize, t) : null;

    if (status?.state === 'downloading') {
        return (
            <div className="book-pack-download book-pack-download--progress" role="status">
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
            <div className="book-pack-download book-pack-download--failed">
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
