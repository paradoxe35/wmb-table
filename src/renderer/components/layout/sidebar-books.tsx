import { memo, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Empty, Spin, Tag, Tooltip } from 'antd';
import { ReadOutlined } from '@ant-design/icons';
import { AnimatePresence, motion } from 'framer-motion';
import type { BookSummary } from '@shared/books.types';
import { getLanguageDisplayName } from '@shared/tts.types';
import { BookPackNotice } from '@renderer/components/book-pack-download';
import { formatBookChapterCount } from '@renderer/lib/book-display';
import { interactiveProps } from '@renderer/utils/interactive';
import ContainerScrollY from '../container-scroll-y';
import SidebarBookChapters from './sidebar-book-chapters';
import { useSidebarBooks } from './use-sidebar-books';
import { useBookPackNotices } from './use-book-pack-notices';

const FLASH_DURATION_MS = 1200;

const BookListItem = memo(function BookListItem({
    book,
    flashing,
    onSelect,
    onUnavailable,
}: {
    book: BookSummary;
    flashing: boolean;
    onSelect: (book: BookSummary) => void;
    /** A click on a book whose text is missing points at its download instead. */
    onUnavailable: (book: BookSummary) => void;
}) {
    const { t } = useTranslation();
    const installed = book.pack.installed;
    const className = [
        'sidebar-item',
        'book-list-item',
        !installed && 'book-list-item--not-installed',
        flashing && 'sidebar-item--flash',
    ]
        .filter(Boolean)
        .join(' ');
    const activate = installed ? () => onSelect(book) : () => onUnavailable(book);

    return (
        <div
            className={className}
            data-book-id={book.bookId}
            title={book.title}
            aria-disabled={!installed || undefined}
            {...interactiveProps(activate)}
        >
            <div className="sidebar-item__left">
                <div className="book-list-item__title">{book.title}</div>
                <div className="sidebar-item__date book-list-item__meta">
                    <span>{formatBookChapterCount(t, book)}</span>
                    {book.isFallback && (
                        <Tooltip
                            title={t(
                                'Ce livre n’existe pas en texte dans votre langue. Il est affiché en {{language}}.',
                                { language: getLanguageDisplayName(book.languageCode) },
                            )}
                        >
                            <Tag className="book-language-badge" bordered={false}>
                                {book.languageCode.toUpperCase()}
                            </Tag>
                        </Tooltip>
                    )}
                </div>
            </div>
        </div>
    );
});

function BooksListState({
    status,
    onRetry,
}: {
    status: 'loading' | 'error' | 'empty';
    onRetry: () => void;
}) {
    const { t } = useTranslation();
    if (status === 'loading') {
        return (
            <div className="flex flex-center" style={{ marginTop: '2rem' }}>
                <Spin />
            </div>
        );
    }
    return (
        <Empty
            image={<ReadOutlined style={{ fontSize: 'var(--fs-9xl)', opacity: 0.3 }} />}
            description={
                status === 'error'
                    ? t('Impossible de charger les livres')
                    : t('Aucun livre disponible')
            }
            style={{ marginTop: '2rem' }}
        >
            {status === 'error' && <Button onClick={onRetry}>{t('Réessayer')}</Button>}
        </Empty>
    );
}

export default function SidebarBooks() {
    const { status, books, contentLanguage, retry } = useSidebarBooks();
    const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
    const [flashBookId, setFlashBookId] = useState<number | null>(null);
    const [attention, setAttention] = useState({ languageCode: '', count: 0 });
    const notices = useBookPackNotices(books);
    const selectedBook = books.find((book) => book.bookId === selectedBookId) ?? null;

    useEffect(() => {
        setSelectedBookId(null);
    }, [contentLanguage]);

    useEffect(() => {
        if (flashBookId == null) return;
        const id = window.setTimeout(() => setFlashBookId(null), FLASH_DURATION_MS);
        return () => window.clearTimeout(id);
    }, [flashBookId]);

    const handleSelect = useCallback((book: BookSummary) => {
        setSelectedBookId(book.bookId);
        setFlashBookId(null);
    }, []);

    const handleUnavailable = useCallback((book: BookSummary) => {
        setAttention((previous) => ({
            languageCode: book.pack.languageCode,
            count: previous.count + 1,
        }));
    }, []);

    const handleBack = useCallback(() => {
        setFlashBookId(selectedBookId);
        setSelectedBookId(null);
    }, [selectedBookId]);

    const listState = books.length > 0 ? null : status === 'ready' ? 'empty' : status;
    const namePacks =
        notices.length > 1 || notices.some(({ pack }) => pack.languageCode !== contentLanguage);

    return (
        <div className="sidebar-books">
            {notices.length > 0 && (
                <div className="sidebar-books__notices">
                    {notices.map(({ pack, kind, finished }) => (
                        <BookPackNotice
                            key={pack.languageCode}
                            pack={pack}
                            kind={kind}
                            finished={finished}
                            showLanguage={namePacks}
                            attention={
                                attention.languageCode === pack.languageCode ? attention.count : 0
                            }
                        />
                    ))}
                </div>
            )}
            <div className="document-list" style={{ flex: 1 }}>
                <ContainerScrollY>
                    {listState ? (
                        <BooksListState status={listState} onRetry={retry} />
                    ) : (
                        books.map((book) => (
                            <BookListItem
                                key={book.bookId}
                                book={book}
                                flashing={flashBookId === book.bookId}
                                onSelect={handleSelect}
                                onUnavailable={handleUnavailable}
                            />
                        ))
                    )}
                </ContainerScrollY>
            </div>
            <AnimatePresence>
                {selectedBook && (
                    <motion.div
                        key="book-chapters"
                        className="sidebar-books__overlay"
                        initial={{ x: '100%' }}
                        animate={{ x: 0 }}
                        exit={{ x: '100%' }}
                        transition={{ duration: 0.22, ease: 'easeOut' }}
                    >
                        <SidebarBookChapters book={selectedBook} onBack={handleBack} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
