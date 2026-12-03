import { useEffect, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Result } from 'antd';
import {
    useDocumentTabsStore,
    useAppStore,
    selectActiveDocumentIdentity,
    selectActiveSermonTab,
    selectActiveTabKey,
} from '@renderer/stores';
import SermonHeader from './sermon-header';
import SermonContentHeader from './sermon-content-header';
import { ParagraphList } from './tts-controls';
import DocumentBody from './document-body';
import {
    resolveSermonScrollPersistence,
    useSermonContent,
    useScrollAndZoom,
    useScrolledPastTitle,
    useSearchHighlight,
    useReferenceNavigation,
    useContextMenuItems,
    useMatchNavigation,
    useDocumentHighlights,
} from './hooks';
import { useTts } from '@renderer/hooks/use-tts';
import { useSermonTranslations } from '@renderer/hooks/use-sermon-translations';
import { useFormatSermonDate, useFormatSermonDateShort } from '@renderer/hooks';
import {
    toSavedSermonRanges,
    toSermonDocumentParagraphs,
    toShownSermonHighlights,
} from '@renderer/lib/sermon-display';
import {
    buildSegmentAnnouncement,
    buildSermonIntroText,
    getLanguageLabelNative,
} from '@shared/tts.types';
import type { AvailableTranslation, HighlightParagraphRange } from '@shared/types';
import { getDocumentIdentityKey } from '@shared/types';

export default function SermonDocumentView() {
    const { t } = useTranslation();
    const { content, loading, unavailable } = useSermonContent();
    const containerRef = useRef<HTMLDivElement>(null);
    const contextTargetRef = useRef<Element | null>(null);
    const search = useSearchHighlight();
    const activeTabKey = useDocumentTabsStore(selectActiveTabKey);
    const updateTabTitle = useDocumentTabsStore((s) => s.updateTabTitle);
    const activeTab = useDocumentTabsStore(selectActiveSermonTab);
    const activeDocumentIdentity = useDocumentTabsStore(selectActiveDocumentIdentity);
    const tabTranslationId = activeTab?.translationId;
    const sermonTranslations = useSermonTranslations(
        activeTab?.documentId,
        activeTab?.languageCode,
    );
    const ttsDocumentKey = activeDocumentIdentity
        ? getDocumentIdentityKey(activeDocumentIdentity)
        : '';
    const { restoreIdentity, readingPositionKey } = resolveSermonScrollPersistence(
        activeTab,
        content,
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

    const paragraphs = useMemo(
        () => toSermonDocumentParagraphs(content?.paragraphs ?? []),
        [content?.paragraphs],
    );

    const documentLanguage = content?.meta.languageCode;
    const formatDate = useFormatSermonDate(documentLanguage);
    const contentMatchesActiveTab =
        !!activeTab &&
        !!content &&
        content.meta.sermonId === activeTab.documentId &&
        content.meta.translationId === activeTab.translationId &&
        content.meta.languageCode === activeTab.languageCode;

    useEffect(() => {
        if (!activeTabKey || !content?.meta.title || !contentMatchesActiveTab) {
            return;
        }

        updateTabTitle(activeTabKey, content.meta.title);
    }, [activeTabKey, content?.meta.title, contentMatchesActiveTab, updateTabTitle]);

    const headerTranslations = useMemo<AvailableTranslation[]>(() => {
        const source = sermonTranslations.length > 0 ? sermonTranslations : content?.meta;
        if (!source) {
            return [];
        }

        return (Array.isArray(source) ? source : [source]).map(
            ({ translationId, languageCode, title, translationName, audioLink }) => ({
                translationId,
                languageCode,
                title,
                translationName,
                hasAudio: Boolean(audioLink),
            }),
        );
    }, [sermonTranslations, content?.meta]);

    const ttsIntroText = useMemo(() => {
        if (!content?.meta) return undefined;
        const { title, dateMs, location, languageCode } = content.meta;
        const dateStr = dateMs ? formatDate(dateMs) : null;
        return buildSermonIntroText(title, dateStr, location, languageCode);
    }, [content?.meta, formatDate]);

    const contentLanguage = useAppStore((s) => s.contentLanguage);
    const langCode = documentLanguage ?? '';
    const tts = useTts(paragraphs, langCode, ttsDocumentKey, {
        introText: ttsIntroText,
        getSegmentLabel: (n) => buildSegmentAnnouncement('paragraph', n, langCode),
    });
    const effectiveTts = useMemo(() => {
        const langMismatch =
            !!content?.meta.languageCode &&
            !!contentLanguage &&
            content.meta.languageCode !== contentLanguage;
        const activeLanguageLabel = contentLanguage
            ? getLanguageLabelNative(contentLanguage)
            : undefined;

        if (!langMismatch) {
            return tts;
        }

        return {
            ...tts,
            canSpeak: false,
            incompatibleMessage: t(
                'La langue du document ne correspond pas à la langue active ({{language}}). Changez la langue dans les paramètres.',
                { language: activeLanguageLabel ?? contentLanguage ?? '' },
            ),
        };
    }, [tts, content?.meta.languageCode, contentLanguage, t]);
    const contextMenuContent = useMemo(() => {
        if (!content || !activeDocumentIdentity) {
            return null;
        }

        return {
            documentTitle: content.meta.title,
            documentIdentity: activeDocumentIdentity,
            languageCode: content.meta.languageCode,
            paragraphs,
            toSavedRanges: (ranges: HighlightParagraphRange[]) =>
                toSavedSermonRanges(paragraphs, ranges),
            sermonDateMs: content.meta.dateMs,
            sermonTranslationId: content.meta.translationId,
            canPlayFromParagraph: effectiveTts.canSpeak,
            playFromParagraph: effectiveTts.playFromParagraph,
        };
    }, [content, activeDocumentIdentity, paragraphs, effectiveTts]);

    const contextMenuItems = useContextMenuItems(contextMenuContent, contextTargetRef);

    const { activeParagraphIndex } = useMatchNavigation(
        containerRef,
        activeTabKey,
        search,
        paragraphs,
        !!restoreIdentity,
    );
    const { highlightsByParagraph: savedHighlightsByParagraph } = useDocumentHighlights(
        activeDocumentIdentity ?? undefined,
    );
    const highlightsByParagraph = useMemo(
        () => toShownSermonHighlights(paragraphs, savedHighlightsByParagraph),
        [paragraphs, savedHighlightsByParagraph],
    );

    const showCompactTitle = useScrolledPastTitle(containerRef, !!content);
    const formatDateShort = useFormatSermonDateShort(documentLanguage);
    const compactTitle = useMemo(() => {
        if (!content?.meta.title) return '';
        const dateLabel = content.meta.dateMs ? formatDateShort(content.meta.dateMs) : '';
        return dateLabel ? `${content.meta.title} — ${dateLabel}` : content.meta.title;
    }, [content?.meta.title, content?.meta.dateMs, formatDateShort]);

    if (unavailable) {
        return (
            <div className="mock-browser-content">
                <Result
                    status="warning"
                    title={t('Cette prédication n’est plus disponible dans cette langue')}
                    subTitle={t('Mettez à jour la langue dans Paramètres › Bibliothèque.')}
                />
            </div>
        );
    }

    return (
        <DocumentBody
            loading={loading}
            ready={!!content}
            containerRef={containerRef}
            contextTargetRef={contextTargetRef}
            documentIdentity={activeDocumentIdentity}
            zoom={zoom}
            contextMenuItems={contextMenuItems}
            header={
                content && (
                    <SermonHeader
                        meta={content.meta}
                        zoom={zoom}
                        availableTranslations={headerTranslations}
                        currentTranslationId={tabTranslationId ?? content.meta.translationId}
                        paragraphs={content.paragraphs}
                        tts={effectiveTts}
                        compactTitle={compactTitle}
                        showCompactTitle={showCompactTitle}
                    />
                )
            }
        >
            {content && <SermonContentHeader meta={content.meta} />}
            {content && (
                <ParagraphList
                    paragraphs={paragraphs}
                    documentKey={ttsDocumentKey}
                    documentIdentity={activeDocumentIdentity}
                    search={search}
                    activeParagraphIndex={activeParagraphIndex}
                    highlightsByParagraph={highlightsByParagraph}
                />
            )}
        </DocumentBody>
    );
}
