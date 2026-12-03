import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Result } from 'antd';
import { CloudDownloadOutlined } from '@ant-design/icons';
import type { BookChapterContent, BookPackInfo } from '@shared/books.types';
import { buildBookCitation, formatBookCitation } from '@shared/book-citation';
import { getDocumentIdentityKey, type HighlightParagraphRange } from '@shared/types';
import { buildSegmentAnnouncement, getLanguageLabelNative } from '@shared/tts.types';
import {
    useAppStore,
    useDocumentTabsStore,
    selectActiveBookTab,
    selectActiveDocumentIdentity,
    selectActiveTabKey,
} from '@renderer/stores';
import { useTts } from '@renderer/hooks/use-tts';
import { BookPackDownloadAction } from '@renderer/components/book-pack-download';
import {
    buildBookSourceTitle,
    buildBookChapterTabTitle,
    describeBookSelection,
    formatBookChapterDisplayHeading,
    formatBookChapterShortLabel,
    toBookDocumentParagraphs,
    toSpokenBookParagraphs,
} from '@renderer/lib/book-display';
import { selectCitedReferenceNotes } from '@renderer/lib/book-reference-notes';
import { ParagraphList, type TtsControls } from './tts-controls';
import { BookReferenceList } from './book-references';
import DocumentBody from './document-body';
import BookHeader from './book-header';
import { useBookChapterNavigation } from './use-book-chapter-navigation';
import { useBookPages } from './use-book-pages';
import {
    buildBookChapterKey,
    resolveBookScrollPersistence,
    useBookChapterContent,
    useContextMenuItems,
    useDocumentHighlights,
    useMatchNavigation,
    useReferenceNavigation,
    useScrollAndZoom,
    useScrolledPastTitle,
    useSearchHighlight,
    type BookChapterError,
} from './hooks';

function BookContentHeader({ content }: { content: BookChapterContent }) {
    const heading = formatBookChapterDisplayHeading(content.book, content.chapter);
    return (
        <div className="sermon-content-header book-content-header" data-document-start dir="auto">
            <div className="book-content-header__book">{content.book.title}</div>
            {heading && <div className="sermon-content-header__date">{heading}</div>}
            <h2 className="sermon-content-header__title book-content-header__title">
                {content.chapter.title}
            </h2>
        </div>
    );
}

function useBookPack(
    bookId: number | undefined,
    languageCode: string | undefined,
    wanted: boolean,
) {
    const [pack, setPack] = useState<BookPackInfo | null>(null);

    useEffect(() => {
        if (!wanted || bookId == null || !languageCode) return;
        let cancelled = false;
        window.api.books
            .getBooks(languageCode)
            .then((books) => {
                if (!cancelled) setPack(books.find((book) => book.bookId === bookId)?.pack ?? null);
            })
            .catch(() => {
                if (!cancelled) setPack(null);
            });
        return () => {
            cancelled = true;
        };
    }, [bookId, languageCode, wanted]);

    return pack ?? (languageCode ? { languageCode, fileSize: 0 } : null);
}

function BookChapterProblem({
    error,
    pack,
    onRetry,
}: {
    error: BookChapterError;
    pack: Pick<BookPackInfo, 'languageCode' | 'fileSize'> | null;
    onRetry: () => void;
}) {
    const { t } = useTranslation();

    if (error === 'pack-missing') {
        return (
            <Result
                icon={<CloudDownloadOutlined />}
                title={t('Le texte de ce livre n’est pas téléchargé')}
                subTitle={t('Téléchargez le texte pour lire ce chapitre.')}
                extra={pack && <BookPackDownloadAction pack={pack} />}
            />
        );
    }

    return (
        <Result
            status="warning"
            title={
                error === 'not-found'
                    ? t('Ce chapitre est introuvable')
                    : t('Impossible de charger ce chapitre')
            }
            extra={
                error === 'failed' && (
                    <Button onClick={onRetry} type="primary">
                        {t('Réessayer')}
                    </Button>
                )
            }
        />
    );
}

function useLanguageMatchedTts(tts: TtsControls, documentLanguage: string | undefined) {
    const { t } = useTranslation();
    const contentLanguage = useAppStore((s) => s.contentLanguage);

    return useMemo(() => {
        if (!documentLanguage || !contentLanguage || documentLanguage === contentLanguage) {
            return tts;
        }
        return {
            ...tts,
            canSpeak: false,
            incompatibleMessage: t(
                'La langue du document ne correspond pas à la langue active ({{language}}). Changez la langue dans les paramètres.',
                { language: getLanguageLabelNative(contentLanguage) },
            ),
        };
    }, [tts, documentLanguage, contentLanguage, t]);
}

export default function BookDocumentView() {
    const activeTab = useDocumentTabsStore(selectActiveBookTab);
    const activeTabKey = useDocumentTabsStore(selectActiveTabKey);
    const activeDocumentIdentity = useDocumentTabsStore(selectActiveDocumentIdentity);
    const updateTabTitle = useDocumentTabsStore((s) => s.updateTabTitle);
    const containerRef = useRef<HTMLDivElement>(null);
    const contextTargetRef = useRef<Element | null>(null);
    const search = useSearchHighlight();
    const { content: loadedContent, loading, error, retry } = useBookChapterContent(activeTab);

    const requestedKey = activeTab
        ? buildBookChapterKey(activeTab.bookLanguageCode, activeTab.bookId, activeTab.bookChapter)
        : null;
    const loadedKey = loadedContent
        ? buildBookChapterKey(
              loadedContent.book.languageCode,
              loadedContent.book.bookId,
              loadedContent.chapter.chapter,
          )
        : null;
    const content = loadedKey && loadedKey === requestedKey ? loadedContent : null;
    const documentLanguage = activeTab?.bookLanguageCode;
    const ttsDocumentKey = activeDocumentIdentity
        ? getDocumentIdentityKey(activeDocumentIdentity)
        : '';

    const paragraphs = useMemo(
        () =>
            toBookDocumentParagraphs(
                content?.paragraphs ?? [],
                content?.book.languageCode ?? '',
                content?.references?.notes,
            ),
        [content?.paragraphs, content?.book.languageCode, content?.references?.notes],
    );
    const pack = useBookPack(activeTab?.bookId, documentLanguage, error === 'pack-missing');

    const { restoreIdentity, readingPositionKey } = resolveBookScrollPersistence(
        activeTab,
        content ? loadedKey : null,
    );
    useReferenceNavigation(containerRef, {
        contentReady: !!content,
        documentIdentity: activeDocumentIdentity,
    });
    const { zoom } = useScrollAndZoom(containerRef, {
        contentReady: !!content,
        restoreIdentity,
        readingPositionKey,
    });
    const { activeParagraphIndex } = useMatchNavigation(
        containerRef,
        activeTabKey,
        search,
        paragraphs,
        !!restoreIdentity,
    );
    const { highlightsByParagraph } = useDocumentHighlights(
        content ? (activeDocumentIdentity ?? undefined) : undefined,
    );
    const { chapters, hasPrev, hasNext, goPrev, goNext, goToChapter } = useBookChapterNavigation(
        activeTab,
        content?.book,
    );
    const pages = useBookPages(containerRef, activeTab, content, chapters, goToChapter);

    useEffect(() => {
        if (!activeTabKey || !content) return;
        updateTabTitle(activeTabKey, buildBookChapterTabTitle(content.book, content.chapter));
    }, [activeTabKey, content, updateTabTitle]);

    const chapterHeading = content
        ? formatBookChapterDisplayHeading(content.book, content.chapter)
        : null;
    const introText = content
        ? [content.book.title, chapterHeading, content.chapter.title].filter(Boolean).join('. ')
        : undefined;
    const ttsLanguage = documentLanguage ?? '';
    const printedNumbers = useMemo(
        () => new Map(paragraphs.map((p) => [p.paragraphIndex, p.displayNumber])),
        [paragraphs],
    );
    const spokenParagraphs = useMemo(() => toSpokenBookParagraphs(paragraphs), [paragraphs]);
    const citedNotes = useMemo(
        () => selectCitedReferenceNotes(paragraphs, content?.references?.notes ?? []),
        [paragraphs, content?.references?.notes],
    );
    const tts = useTts(spokenParagraphs, ttsLanguage, ttsDocumentKey, {
        introText,
        getSegmentLabel: (lineIndex) => {
            const printed = Number(printedNumbers.get(lineIndex));
            return Number.isInteger(printed) && printed > 0
                ? buildSegmentAnnouncement('paragraph', printed, ttsLanguage)
                : null;
        },
    });
    const effectiveTts = useLanguageMatchedTts(tts, documentLanguage);

    const sourceTitle = content ? buildBookSourceTitle(content.book, content.chapter) : '';
    const contextMenuContent = useMemo(() => {
        if (!content || !activeDocumentIdentity) return null;
        return {
            documentTitle: sourceTitle,
            documentIdentity: activeDocumentIdentity,
            languageCode: content.book.languageCode,
            paragraphs,
            describeSource: (ranges: HighlightParagraphRange[]) =>
                describeBookSelection(content.book, content.chapter, paragraphs, ranges),
            canPlayFromParagraph: effectiveTts.canSpeak,
            playFromParagraph: effectiveTts.playFromParagraph,
        };
    }, [content, activeDocumentIdentity, sourceTitle, paragraphs, effectiveTts]);
    const contextMenuItems = useContextMenuItems(contextMenuContent, contextTargetRef, 'book');

    const showCompactTitle = useScrolledPastTitle(containerRef, !!content);
    const describeMatchParagraph = useCallback(
        (lineIndex: number) => {
            const paragraph = content?.paragraphs.find((line) => line.lineIndex === lineIndex);
            if (!content || !paragraph) return '';
            // The header already names the Stone, so only its footnotes are worth repeating.
            return formatBookCitation(
                buildBookCitation(
                    content.book.bookId,
                    content.book.languageCode,
                    '',
                    paragraph.reference,
                ),
            );
        },
        [content],
    );
    const shortLabel = content ? formatBookChapterShortLabel(content.book, content.chapter) : '';
    const compactTitle = content ? `${content.book.title} — ${shortLabel}` : '';

    if (!loading && error && activeTab) {
        return (
            <div className="mock-browser-content">
                <BookChapterProblem error={error} pack={pack} onRetry={retry} />
            </div>
        );
    }

    return (
        <DocumentBody
            loading={loading || (!content && !error)}
            ready={!!content}
            containerRef={containerRef}
            contextTargetRef={contextTargetRef}
            documentIdentity={activeDocumentIdentity}
            zoom={zoom}
            contextMenuItems={contextMenuItems}
            describeParagraph={describeMatchParagraph}
            header={
                <BookHeader
                    chapterLabel={shortLabel}
                    zoom={zoom}
                    hasPrev={hasPrev}
                    hasNext={hasNext}
                    onPrev={goPrev}
                    onNext={goNext}
                    sections={content?.chapter.sections ?? []}
                    pages={pages}
                    tts={effectiveTts}
                    compactTitle={compactTitle}
                    showCompactTitle={showCompactTitle}
                />
            }
        >
            {content && <BookContentHeader content={content} />}
            <div className="book-body" dir="auto">
                <ParagraphList
                    paragraphs={paragraphs}
                    documentKey={ttsDocumentKey}
                    documentIdentity={activeDocumentIdentity}
                    search={search}
                    activeParagraphIndex={activeParagraphIndex}
                    highlightsByParagraph={highlightsByParagraph}
                />
            </div>
            {content && citedNotes.length > 0 && (
                <BookReferenceList notes={citedNotes} languageCode={content.book.languageCode} />
            )}
        </DocumentBody>
    );
}
