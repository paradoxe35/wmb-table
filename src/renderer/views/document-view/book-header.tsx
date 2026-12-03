import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Empty, Modal, Space, Tooltip } from 'antd';
import {
    LeftOutlined,
    RightOutlined,
    SearchOutlined,
    UnorderedListOutlined,
} from '@ant-design/icons';
import type { BookSection } from '@shared/books.types';
import { formatBookPages } from '@shared/book-citation';
import { useDocumentTabsStore, useSearchStore, selectActiveTabKey } from '@renderer/stores';
import { ReadingModeToggle } from '@renderer/components/reading-mode-toggle';
import { DOCUMENT_CONTAINER_ID } from '@renderer/utils/events';
import { scrollToParagraph } from '@renderer/utils/scroll-to-paragraph';
import { interactiveProps } from '@renderer/utils/interactive';
import { TtsButton, ZoomControls, type TtsControls } from './tts-controls';
import { DocumentHeaderTitle } from './document-header-title';
import { useDocumentZoom } from './hooks';
import { BookPagePicker } from './book-page-picker';
import type { BookPages } from './use-book-pages';

function BookSectionNavigator({
    open,
    sections,
    onClose,
}: {
    open: boolean;
    sections: BookSection[];
    onClose: () => void;
}) {
    const { t } = useTranslation();

    const jumpTo = useCallback(
        (lineIndex: number) => {
            onClose();
            requestAnimationFrame(() => {
                scrollToParagraph(document.getElementById(DOCUMENT_CONTAINER_ID), lineIndex);
            });
        },
        [onClose],
    );

    return (
        <Modal
            title={t('Sections du chapitre')}
            open={open}
            footer={null}
            onCancel={onClose}
            width={480}
        >
            {sections.length === 0 ? (
                <Empty description={t('Ce chapitre n’a pas de sections')} />
            ) : (
                <div className="book-section-list">
                    {sections.map((section, index) => (
                        <div
                            key={section.lineIndex}
                            className="book-section-list__item"
                            {...interactiveProps(() => jumpTo(section.lineIndex))}
                        >
                            <span className="book-section-list__number">{index + 1}</span>
                            <span className="book-section-list__title">{section.title}</span>
                        </div>
                    ))}
                </div>
            )}
        </Modal>
    );
}

function BookPageButton({ pages, onClick }: { pages: BookPages; onClick: () => void }) {
    const { t } = useTranslation();
    const currentPage = pages.currentPage
        ? formatBookPages(pages.languageCode, pages.currentPage)
        : null;

    return (
        <Tooltip title={t('Aller à la page')}>
            <Button
                type="text"
                size="small"
                className="book-page-button"
                onClick={onClick}
                aria-label={
                    currentPage ? `${t('Aller à la page')} (${currentPage})` : t('Aller à la page')
                }
            >
                {currentPage ?? t('Page')}
            </Button>
        </Tooltip>
    );
}

export default function BookHeader({
    chapterLabel,
    zoom,
    hasPrev,
    hasNext,
    onPrev,
    onNext,
    sections,
    pages,
    tts,
    compactTitle,
    showCompactTitle,
}: {
    chapterLabel: string;
    zoom: number;
    hasPrev: boolean;
    hasNext: boolean;
    onPrev: () => void;
    onNext: () => void;
    sections: BookSection[];
    pages: BookPages | null;
    tts: TtsControls;
    compactTitle: string;
    showCompactTitle: boolean;
}) {
    const { t } = useTranslation();
    const [sectionsOpen, setSectionsOpen] = useState(false);
    const [pagesOpen, setPagesOpen] = useState(false);
    const openSearchBar = useSearchStore((s) => s.openSearchBar);
    const activeTabKey = useDocumentTabsStore(selectActiveTabKey);
    const { zoomIn, zoomOut } = useDocumentZoom(zoom);
    const closeSections = useCallback(() => setSectionsOpen(false), []);
    const closePages = useCallback(() => setPagesOpen(false), []);

    return (
        <>
            <div className="sermon-header">
                <div className="sermon-header__side sermon-header__side--left">
                    <div className="bible-chapter-nav">
                        <Tooltip title={t('Chapitre précédent')}>
                            <Button
                                type="text"
                                size="small"
                                icon={<LeftOutlined />}
                                disabled={!hasPrev}
                                onClick={onPrev}
                                aria-label={t('Chapitre précédent')}
                            />
                        </Tooltip>
                        <span className="bible-chapter-nav__title" title={chapterLabel}>
                            {chapterLabel}
                        </span>
                        <Tooltip title={t('Chapitre suivant')}>
                            <Button
                                type="text"
                                size="small"
                                icon={<RightOutlined />}
                                disabled={!hasNext}
                                onClick={onNext}
                                aria-label={t('Chapitre suivant')}
                            />
                        </Tooltip>
                    </div>
                </div>
                <DocumentHeaderTitle title={compactTitle} visible={showCompactTitle} />
                <div className="sermon-header__side sermon-header__side--right">
                    <Space size="small" className="sermon-header__group">
                        <TtsButton tts={tts} />
                    </Space>
                    <Space size="small" className="sermon-header__group">
                        <ZoomControls zoom={zoom} onZoomIn={zoomIn} onZoomOut={zoomOut} />
                    </Space>
                    <Space size="small" className="sermon-header__group">
                        <Tooltip title={t('Sections du chapitre')}>
                            <Button
                                type="text"
                                size="small"
                                icon={<UnorderedListOutlined />}
                                disabled={sections.length === 0}
                                onClick={() => setSectionsOpen(true)}
                                aria-label={t('Sections du chapitre')}
                            />
                        </Tooltip>
                        {pages && (
                            <BookPageButton pages={pages} onClick={() => setPagesOpen(true)} />
                        )}
                        <Tooltip title={t('Rechercher')}>
                            <Button
                                type="text"
                                size="small"
                                icon={<SearchOutlined />}
                                onClick={() => activeTabKey && openSearchBar(activeTabKey)}
                                aria-label={t('Rechercher')}
                            />
                        </Tooltip>
                        <ReadingModeToggle />
                    </Space>
                </div>
            </div>
            <BookSectionNavigator open={sectionsOpen} sections={sections} onClose={closeSections} />
            {pages && <BookPagePicker open={pagesOpen} pages={pages} onClose={closePages} />}
        </>
    );
}
