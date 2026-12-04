import { Button, Popconfirm, Progress, Typography } from 'antd';
import { DeleteOutlined, DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import { formatBytes } from '@renderer/views/options/settings/tts-shared';

const { Text } = Typography;

export type LanguageItem = {
    code: string;
    language: string;
    enLanguage: string;
    installed: boolean;
    updateAvailable: boolean;
    sermonsCount: number;
    sizeOnDisk: number;
    filesize: number;
};

function LanguageActions({
    lang,
    isDownloading,
    downloadPercent,
    onInstall,
    onDelete,
}: {
    lang: LanguageItem;
    isDownloading: boolean;
    downloadPercent: number;
    onInstall: () => void;
    onDelete: () => void;
}) {
    const { t } = useTranslation();

    if (isDownloading) {
        return <Progress type="circle" size={28} percent={downloadPercent} />;
    }
    if (lang.installed && lang.updateAvailable) {
        return (
            <Button block size="small" type="primary" icon={<ReloadOutlined />} onClick={onInstall}>
                {t('Mettre à jour')}
            </Button>
        );
    }
    if (lang.installed) {
        return (
            <Popconfirm
                title={t('Supprimer cette langue ?')}
                description={t('Les données de cette langue seront supprimées du disque.')}
                onConfirm={onDelete}
                okText={t('Supprimer')}
                cancelText={t('Annuler')}
                okButtonProps={{ danger: true }}
            >
                <Button block type="text" danger size="small" icon={<DeleteOutlined />}>
                    {t('Supprimer')}
                </Button>
            </Popconfirm>
        );
    }
    return (
        <Button block size="small" icon={<DownloadOutlined />} onClick={onInstall}>
            {t('Télécharger')}
        </Button>
    );
}

export default function LanguageRow({
    lang,
    isActive,
    isDownloading,
    downloadPercent,
    onSelect,
    onInstall,
    onDelete,
}: {
    lang: LanguageItem;
    isActive: boolean;
    isDownloading: boolean;
    downloadPercent: number;
    onSelect: () => void;
    onInstall: () => void;
    onDelete: () => void;
}) {
    const { t } = useTranslation();
    const displayName =
        lang.language !== lang.enLanguage ? `${lang.language} (${lang.enLanguage})` : lang.language;
    const size = formatBytes(lang.installed ? lang.sizeOnDisk : lang.filesize, t);
    const selectable = lang.installed && !isActive;

    return (
        <div
            className="library-language-row"
            style={{
                display: 'grid',
                gridTemplateColumns: 'subgrid',
                gridColumn: '1 / -1',
                alignItems: 'center',
                columnGap: 12,
                padding: '10px 12px',
                borderBottom: '1px solid var(--ant-color-border-secondary)',
                cursor: selectable ? 'pointer' : 'default',
                background: isActive ? 'var(--ant-color-primary-bg)' : undefined,
                transition: 'background 0.15s',
            }}
            onMouseEnter={(e) => {
                if (selectable) {
                    e.currentTarget.style.background = 'var(--ant-color-fill-quaternary)';
                }
            }}
            onMouseLeave={(e) => {
                if (selectable) {
                    e.currentTarget.style.background = '';
                }
            }}
            onClick={selectable ? onSelect : undefined}
        >
            <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, minWidth: 0 }}>
                    <Text
                        className="library-language-row__name"
                        ellipsis={{ tooltip: displayName }}
                        style={{ fontWeight: 500, minWidth: 0 }}
                    >
                        {displayName}
                    </Text>
                    {isActive && (
                        <Text
                            className="library-language-row__active"
                            style={{
                                flexShrink: 0,
                                color: 'var(--ant-color-primary)',
                                fontSize: 'var(--fs-rel-xl)',
                            }}
                        >
                            {t('Actif')}
                        </Text>
                    )}
                </div>
                <Text
                    type="secondary"
                    className="library-language-row__details"
                    ellipsis
                    style={{ display: 'block', fontSize: 'var(--fs-rel-xl)' }}
                >
                    {lang.sermonsCount} {t('sermons')} — {size}
                    {lang.updateAvailable && (
                        <>
                            {' · '}
                            <span style={{ color: 'var(--ant-color-warning-text)' }}>
                                {t('Mise à jour disponible')}
                            </span>
                        </>
                    )}
                </Text>
            </div>
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                }}
                onClick={(e) => e.stopPropagation()}
            >
                <LanguageActions
                    lang={lang}
                    isDownloading={isDownloading}
                    downloadPercent={downloadPercent}
                    onInstall={onInstall}
                    onDelete={onDelete}
                />
            </div>
        </div>
    );
}
