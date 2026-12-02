import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Divider, Empty, Input, Spin, Typography } from 'antd';
import { LeftOutlined, SearchOutlined } from '@ant-design/icons';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { BookChapterSummary, BookSummary } from '@shared/books.types';
import { useOpenDocumentRequest } from '@renderer/hooks';
import { useBookChapters } from '@renderer/hooks/use-book-chapters';
import { useDocumentTabsStore, selectActiveBookTab } from '@renderer/stores';
import {
    bookChapterMarker,
    buildBookChapterTabTitle,
    filterBookChapters,
} from '@renderer/lib/book-display';
import { interactiveProps } from '@renderer/utils/interactive';
import { formatBookPages, getBookCitationStyle } from '@shared/book-citation';
import ContainerScrollY from '../container-scroll-y';
import { BookChapterMarker } from '../book-chapter-marker';

const ChapterRow = memo(function ChapterRow({
    chapter,
    active,
    startPage,
    onOpen,
}: {
    chapter: BookChapterSummary;
    active: boolean;
    /** "p. 11", as the edition's table of contents prints it. */
    startPage: string | null;
    onOpen: (chapter: BookChapterSummary) => void;
}) {
    const className = active ? 'book-chapter-row book-chapter-row--active' : 'book-chapter-row';
    return (
        <div
            className={className}
            data-chapter={chapter.chapter}
            title={chapter.title}
            {...interactiveProps(() => onOpen(chapter))}
        >
            <BookChapterMarker
                label={chapter.label}
                className="book-chapter-row__marker"
                active={active}
            />
            <span className="book-chapter-row__title">{chapter.title}</span>
            {startPage && <span className="book-chapter-row__page">{startPage}</span>}
        </div>
    );
});

function ChapterList({
    book,
    chapters,
    onOpen,
}: {
    book: BookSummary;
    chapters: BookChapterSummary[];
    onOpen: (chapter: BookChapterSummary) => void;
}) {
    const activeTab = useDocumentTabsStore(selectActiveBookTab);
    const activeChapter =
        activeTab?.bookId === book.bookId && activeTab.bookLanguageCode === book.languageCode
            ? activeTab.bookChapter
            : null;
    const showsPages = getBookCitationStyle(book.bookId) === 'page';

    return (
        <>
            {chapters.map((chapter) => (
                <ChapterRow
                    key={chapter.chapter}
                    chapter={chapter}
                    active={chapter.chapter === activeChapter}
                    startPage={
                        showsPages && chapter.pdf?.startPage
                            ? formatBookPages(book.languageCode, chapter.pdf.startPage)
                            : null
                    }
                    onOpen={onOpen}
                />
            ))}
        </>
    );
}

const SEARCH_ICON_WIDTH = 28;
const SEARCH_OPEN_WIDTH = 150;

export default function SidebarBookChapters({
    book,
    onBack,
}: {
    book: BookSummary;
    onBack: () => void;
}) {
    const { t } = useTranslation();
    const openDocumentRequest = useOpenDocumentRequest();
    const { chapters, status, retry } = useBookChapters(book.bookId, book.languageCode);
    const [query, setQuery] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const reduceMotion = useReducedMotion();
    const searchShown = searchOpen || !!query;
    const searchTransition = reduceMotion
        ? { duration: 0 }
        : { duration: 0.28, ease: [0.4, 0, 0.2, 1] as const };
    const closeSearchIfEmpty = () => {
        if (!query) setSearchOpen(false);
    };
    const visibleChapters = useMemo(() => filterBookChapters(chapters, query), [chapters, query]);
    const longestMarker = useMemo(
        () => Math.max(0, ...chapters.map((chapter) => bookChapterMarker(chapter.label).length)),
        [chapters],
    );

    const openChapter = (chapter: BookChapterSummary) => {
        void openDocumentRequest({
            title: buildBookChapterTabTitle(book, chapter),
            documentType: 'book',
            bookId: book.bookId,
            bookChapter: chapter.chapter,
            bookLanguageCode: book.languageCode,
        });
    };

    return (
        <div className="book-chapters" data-marker-length={Math.min(longestMarker, 4)}>
            <div className="book-chapters__header">
                <Button
                    type="text"
                    size="small"
                    icon={<LeftOutlined />}
                    onClick={onBack}
                    aria-label={t('Retour')}
                />
                <Typography.Text
                    strong
                    ellipsis
                    className="book-chapters__title"
                    title={book.title}
                >
                    {book.title}
                </Typography.Text>
                <motion.div
                    className="book-chapters__search-slot"
                    initial={false}
                    animate={{ width: searchShown ? SEARCH_OPEN_WIDTH : SEARCH_ICON_WIDTH }}
                    transition={searchTransition}
                >
                    <AnimatePresence initial={false} mode="popLayout">
                        {searchShown ? (
                            <motion.div
                                key="field"
                                className="book-chapters__search-field"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0, transition: { duration: 0 } }}
                                transition={searchTransition}
                            >
                                <Input
                                    size="small"
                                    allowClear
                                    autoFocus
                                    className="book-chapters__search"
                                    prefix={<SearchOutlined />}
                                    placeholder={t('Chapitre')}
                                    aria-label={t('Rechercher un chapitre')}
                                    value={query}
                                    onChange={(event) => setQuery(event.target.value)}
                                    onBlur={closeSearchIfEmpty}
                                    onKeyDown={(event) => {
                                        if (event.key !== 'Escape') return;
                                        setQuery('');
                                        setSearchOpen(false);
                                    }}
                                />
                            </motion.div>
                        ) : (
                            <motion.div
                                key="icon"
                                initial={{ opacity: 0, scale: 0.8 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, transition: { duration: 0 } }}
                                transition={searchTransition}
                            >
                                <Button
                                    type="text"
                                    size="small"
                                    className="book-chapters__search-toggle"
                                    icon={<SearchOutlined />}
                                    onClick={() => setSearchOpen(true)}
                                    aria-label={t('Rechercher un chapitre')}
                                    title={t('Rechercher un chapitre')}
                                />
                            </motion.div>
                        )}
                    </AnimatePresence>
                </motion.div>
            </div>
            <Divider style={{ margin: 0 }} />
            <ContainerScrollY>
                {status === 'loading' && (
                    <div className="flex flex-center" style={{ marginTop: '2rem' }}>
                        <Spin />
                    </div>
                )}
                {status === 'error' && (
                    <Empty
                        description={t('Impossible de charger les chapitres')}
                        style={{ marginTop: '2rem' }}
                    >
                        <Button onClick={retry}>{t('Réessayer')}</Button>
                    </Empty>
                )}
                {status === 'ready' && visibleChapters.length === 0 && (
                    <Empty
                        image={Empty.PRESENTED_IMAGE_SIMPLE}
                        description={t('Aucun chapitre trouvé')}
                        style={{ marginTop: '2rem' }}
                    />
                )}
                {status === 'ready' && (
                    <ChapterList book={book} chapters={visibleChapters} onOpen={openChapter} />
                )}
            </ContainerScrollY>
        </div>
    );
}
