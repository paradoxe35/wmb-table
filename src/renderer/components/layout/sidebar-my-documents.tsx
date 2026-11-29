import { useTranslation } from 'react-i18next';
import { Button, Divider, Typography } from 'antd';
import { PlusOutlined, FileTextOutlined } from '@ant-design/icons';
import { getLanguageDisplayName } from '@shared/tts.types';
import ContainerScrollY from '../container-scroll-y';
import { useDocumentTabsStore, useCustomDocumentsStore, selectActiveTab } from '@renderer/stores';
import { useOpenDocumentRequest } from '@renderer/hooks';
import { CUSTOM_DOCUMENT_EVENT } from '@renderer/utils/events';
import { interactiveProps } from '@renderer/utils/interactive';

const openCustomDocumentModal = () => {
    window.dispatchEvent(new Event(CUSTOM_DOCUMENT_EVENT.openModal));
};

export default function SidebarMyDocuments() {
    const { t } = useTranslation();
    const customDocuments = useCustomDocumentsStore((s) => s.customDocuments);
    const activeTab = useDocumentTabsStore(selectActiveTab);
    const openDocumentRequest = useOpenDocumentRequest();
    const activeCustomDocumentId = activeTab?.type === 'custom' ? activeTab.documentId : null;

    if (customDocuments.length === 0) {
        return (
            <div
                style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '2rem 1rem',
                    gap: 12,
                    flex: 1,
                }}
            >
                <FileTextOutlined style={{ fontSize: 'var(--fs-9xl)', opacity: 0.3 }} />
                <Typography.Text type="secondary" style={{ textAlign: 'center' }}>
                    {t('Aucun document ajouté')}
                </Typography.Text>
                <Button type="primary" icon={<PlusOutlined />} onClick={openCustomDocumentModal}>
                    {t('Ajouter un document')}
                </Button>
            </div>
        );
    }

    return (
        <>
            <div style={{ padding: '8px 10px 4px', display: 'flex', justifyContent: 'center' }}>
                <Button
                    type="text"
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={openCustomDocumentModal}
                >
                    {t('Gérer mes documents')}
                </Button>
            </div>
            <Divider style={{ padding: 0, margin: 0 }} />
            <div className="document-list" style={{ flex: 1 }}>
                <ContainerScrollY>
                    {customDocuments.map((d, i) => (
                        <div
                            key={d.id || i}
                            className={`sidebar-item ${activeCustomDocumentId === d.id ? 'sidebar-item--active' : ''}`}
                            {...interactiveProps(() =>
                                openDocumentRequest({
                                    title: d.title,
                                    documentType: 'custom',
                                    customDocumentId: d.id,
                                }),
                            )}
                            title={d.title}
                        >
                            <div className="sidebar-item__left">
                                <div className="sidebar-item__title">{d.title}</div>
                                <div className="sidebar-item__date">
                                    {new Date(d.createdAt).toLocaleDateString()}
                                </div>
                                <div className="sidebar-item__date">
                                    {getLanguageDisplayName(d.languageCode)}
                                </div>
                            </div>
                            <div className="sidebar-item__right" style={{ alignSelf: 'center' }}>
                                <FileTextOutlined style={{ opacity: 0.4 }} />
                            </div>
                        </div>
                    ))}
                </ContainerScrollY>
            </div>
        </>
    );
}
