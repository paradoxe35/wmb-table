import { useState } from 'react';
import { Button, Modal, Progress, Tag, Typography } from 'antd';
import { CheckCircleOutlined, DownloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import type { BibleVersionInfo } from '@shared/types';
import { useBibleVersions } from '@renderer/hooks/use-bible-versions';

function VersionAction({
    version,
    isActive,
    progress,
    onDownload,
    onUse,
}: {
    version: BibleVersionInfo;
    isActive: boolean;
    progress: number | undefined;
    onDownload: () => void;
    onUse: () => void;
}) {
    const { t } = useTranslation();

    if (progress != null) {
        return (
            <Progress
                type="circle"
                size={24}
                percent={progress}
                aria-label={t('Téléchargement de {{name}}', { name: version.name })}
            />
        );
    }
    if (!version.available) {
        return (
            <Button size="small" icon={<DownloadOutlined />} onClick={onDownload}>
                {t('Télécharger')}
            </Button>
        );
    }
    if (isActive) {
        return (
            <Tag color="blue" icon={<CheckCircleOutlined />} style={{ margin: 0 }}>
                {t('Actif')}
            </Tag>
        );
    }
    return (
        <Button size="small" type="primary" onClick={onUse}>
            {t('Utiliser cette version')}
        </Button>
    );
}

export default function BibleVersionsModal({
    open,
    onClose,
}: {
    open: boolean;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const {
        versions,
        activeVersion,
        downloadable,
        downloadProgress,
        handleSwitch,
        handleDownload,
    } = useBibleVersions();
    const [downloadedHere, setDownloadedHere] = useState<string[]>([]);
    const rows = versions.filter(
        (version) => !version.available || downloadedHere.includes(version.abbreviation),
    );

    const download = (abbreviation: string) => {
        setDownloadedHere((previous) =>
            previous.includes(abbreviation) ? previous : [...previous, abbreviation],
        );
        handleDownload(abbreviation);
    };

    return (
        <Modal
            title={t('Versions bibliques')}
            open={open}
            onCancel={onClose}
            footer={null}
            width={480}
        >
            <div className="bible-versions-modal">
                {rows.map((version) => (
                    <div
                        key={version.abbreviation}
                        className="bible-versions-modal__row"
                        style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 12,
                            padding: '10px 12px',
                            borderBottom: '1px solid var(--ant-color-border-secondary)',
                        }}
                    >
                        <Typography.Text ellipsis={{ tooltip: version.name }} style={{ flex: 1 }}>
                            {version.name}
                        </Typography.Text>
                        <div style={{ flexShrink: 0, display: 'flex' }}>
                            <VersionAction
                                version={version}
                                isActive={activeVersion === version.abbreviation}
                                progress={downloadProgress[version.abbreviation]}
                                onDownload={() => download(version.abbreviation)}
                                onUse={() => void handleSwitch(version.abbreviation)}
                            />
                        </div>
                    </div>
                ))}
                {downloadable.length === 0 && (
                    <Typography.Paragraph
                        type="secondary"
                        style={{ margin: 0, padding: '12px 12px 0' }}
                    >
                        <CheckCircleOutlined style={{ color: 'var(--ant-color-success)' }} />{' '}
                        {t('Toutes les versions bibliques de cette langue sont installées.')}
                    </Typography.Paragraph>
                )}
            </div>
        </Modal>
    );
}
