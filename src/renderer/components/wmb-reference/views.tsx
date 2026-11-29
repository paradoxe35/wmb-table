import { Empty, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';

import { useFormatSermonDate } from '@renderer/hooks';
import { getUnsupportedDocumentMessage } from '@renderer/lib/unsupported-document';

import type {
    BibleReferenceContent,
    BookReferenceContent,
    DocReferenceContent,
    SermonReferenceContent,
    UnsupportedReferenceContent,
} from './content';

function ReferenceCard({
    label,
    title,
    meta,
    children,
}: {
    label: string;
    title: string;
    meta?: React.ReactNode;
    children: React.ReactNode;
}) {
    return (
        <motion.div
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
        >
            <div className="wmb-reference__label">{label}</div>
            <div className="wmb-reference__title">{title}</div>
            {meta && <div className="wmb-reference__meta">{meta}</div>}
            <div className="wmb-reference__body">{children}</div>
        </motion.div>
    );
}

export function SermonReferenceView({ content }: { content: SermonReferenceContent }) {
    const { t } = useTranslation();
    const formatDate = useFormatSermonDate();

    const metaLine =
        content.dateMs != null
            ? `${formatDate(content.dateMs)}${content.location ? ` — ${content.location}` : ''}`
            : (content.location ?? undefined);

    return (
        <ReferenceCard label={t('Sermon')} title={content.title} meta={metaLine}>
            {content.paragraphText ? (
                <>
                    {content.paragraphIndex != null && (
                        <Typography.Text strong>
                            {t('Paragraphe {{n}}', { n: content.paragraphIndex })}
                        </Typography.Text>
                    )}
                    <p className="wmb-reference__paragraph">{content.paragraphText}</p>
                </>
            ) : (
                <Typography.Text type="secondary">
                    {content.paragraphIndex != null
                        ? `${t('Paragraphe {{n}}', { n: content.paragraphIndex })} — ${t('Référence introuvable')}`
                        : t('Référence introuvable')}
                </Typography.Text>
            )}
        </ReferenceCard>
    );
}

export function BibleReferenceView({ content }: { content: BibleReferenceContent }) {
    const { t } = useTranslation();
    return (
        <ReferenceCard
            label={t('Bible')}
            title={content.label}
            meta={content.versionAbbreviation.toUpperCase()}
        >
            {content.verses.length === 0 ? (
                <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={t('Référence introuvable')}
                />
            ) : (
                content.verses.map((verse) => (
                    <div key={verse.id} className="wmb-reference__verse">
                        <Typography.Text strong className="wmb-reference__verse-ref">
                            {verse.bookName} {verse.chapter}:{verse.verse}
                        </Typography.Text>{' '}
                        <span>{verse.content}</span>
                    </div>
                ))
            )}
        </ReferenceCard>
    );
}

export function DocReferenceView({ content }: { content: DocReferenceContent }) {
    const { t } = useTranslation();
    return (
        <ReferenceCard label={t('Document personnalisé')} title={content.title}>
            {content.contentSnippet ? (
                <p className="wmb-reference__paragraph">{content.contentSnippet}</p>
            ) : (
                <Typography.Text type="secondary">
                    {t("Aucun document n'a été attribué pour cette référence")}
                </Typography.Text>
            )}
        </ReferenceCard>
    );
}

function BookLineBody({ content }: { content: BookReferenceContent }) {
    const { t } = useTranslation();
    const lineLabel =
        content.lineIndex != null ? t('Paragraphe {{n}}', { n: content.lineIndex }) : null;

    if (content.lineText) {
        return (
            <>
                {lineLabel && <Typography.Text strong>{lineLabel}</Typography.Text>}
                <p className="wmb-reference__paragraph">{content.lineText}</p>
            </>
        );
    }
    if (!content.textInstalled) {
        return (
            <Typography.Text type="secondary">
                {t('Téléchargez le texte de ce livre depuis l’onglet Livres pour le lire.')}
            </Typography.Text>
        );
    }
    if (!lineLabel) return null;
    return (
        <Typography.Text type="secondary">
            {`${lineLabel} — ${t('Référence introuvable')}`}
        </Typography.Text>
    );
}

export function BookReferenceView({ content }: { content: BookReferenceContent }) {
    const showTitle = content.chapterTitle && content.chapterTitle !== content.chapterHeading;
    return (
        <ReferenceCard
            label={content.bookTitle}
            title={content.chapterHeading}
            meta={showTitle ? content.chapterTitle : undefined}
        >
            <BookLineBody content={content} />
        </ReferenceCard>
    );
}

export function UnsupportedReferenceView({ content }: { content: UnsupportedReferenceContent }) {
    const { t } = useTranslation();
    return (
        <ReferenceCard label={t('Document')} title={content.title}>
            <Typography.Text type="secondary" className="wmb-reference__unsupported">
                {getUnsupportedDocumentMessage()}
            </Typography.Text>
        </ReferenceCard>
    );
}
