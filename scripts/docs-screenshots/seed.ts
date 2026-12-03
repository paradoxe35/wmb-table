import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { BookChapterSummary, BookInfo } from '@shared/books.types';
import type {
    BibleBook,
    DocumentReference,
    DocumentTab,
    HistoryEntryCreateData,
    ParagraphReference,
    SermonDocumentIdentity,
} from '@shared/types';
import { withPlainApostrophes, type DocsApp } from './docs-app';
import { buildSimplePdf } from './simple-pdf';
import type {
    BibleVerseRef,
    HistoryDaySeed,
    HistoryEntrySeed,
    SermonPassage,
    StudyContent,
} from './content/types';

const HIGHLIGHT_COLORS: Record<string, string> = {
    yellow: '#FFF59D',
    green: '#C5E1A5',
    blue: '#90CAF9',
    pink: '#F8BBD0',
    orange: '#FFCC80',
    purple: '#D1C4E9',
};

const LOCALES: Record<string, string> = { fr: 'fr-FR', en: 'en-US', es: 'es-ES' };

interface SermonMeta {
    sermonId: string;
    translationId: number;
    title: string;
    audioLink: string | null;
    dateMs: number;
}

interface Paragraph {
    paragraphIndex: number;
    content: string;
}

interface SeededPassage {
    identity: SermonDocumentIdentity;
    title: string;
    /** The phrase as the pack writes it. */
    phrase: string;
    startOffset: number;
    endOffset: number;
    paragraphText: string;
}

/** What the screenshots need to know about the seeded profile. */
export interface SeedResult {
    sermons: Map<string, SermonMeta>;
    bibleVersion: string;
    subjectIds: Map<string, string>;
    noteIds: Map<string, string>;
    customDocumentIds: string[];
}

/** Fills a fresh profile with a pastor's study material, through the app's own preload API. */
export class StudySeeder {
    private readonly app: DocsApp;
    private readonly content: StudyContent;
    private readonly paragraphs = new Map<string, Paragraph[]>();
    private sermons = new Map<string, SermonMeta>();
    private bibleVersion = '';

    constructor(app: DocsApp, content: StudyContent) {
        this.app = app;
        this.content = content;
    }

    async seed(): Promise<SeedResult> {
        await this.loadSermons();
        this.bibleVersion = await this.app.evaluate<string>(
            '(async () => (await window.api.bible.getActiveVersion()).abbreviation)()',
        );
        await this.seedHistory();
        await this.seedHighlights();
        const subjectIds = await this.seedSubjects();
        const noteIds = await this.seedNotes();
        const customDocumentIds = await this.seedCustomDocuments();
        await this.seedTabs();
        return {
            sermons: this.sermons,
            bibleVersion: this.bibleVersion,
            subjectIds,
            noteIds,
            customDocumentIds,
        };
    }

    private call<T>(method: string, ...args: unknown[]): Promise<T> {
        const list = args.map((arg) => JSON.stringify(arg)).join(', ');
        return this.app.evaluate<T>(`window.api.${method}(${list})`, 120_000);
    }

    /** Prefers the translation with an audio recording, the one a reader usually opens. */
    private async loadSermons(): Promise<void> {
        const list = await this.call<SermonMeta[]>('documents.getSermonList', this.content.lang);
        for (const sermon of list) {
            const known = this.sermons.get(sermon.sermonId);
            if (!known || (!known.audioLink && sermon.audioLink)) {
                this.sermons.set(sermon.sermonId, sermon);
            }
        }
    }

    sermon(sermonId: string): SermonMeta {
        const sermon = this.sermons.get(sermonId);
        if (!sermon)
            throw new Error(`Sermon ${sermonId} is not in the ${this.content.lang} library`);
        return sermon;
    }

    private identity(sermonId: string): SermonDocumentIdentity {
        const sermon = this.sermon(sermonId);
        return sermonIdentity(sermonId, sermon.translationId, this.content.lang);
    }

    private async paragraphText(sermonId: string, paragraph: number): Promise<string> {
        if (!this.paragraphs.has(sermonId)) {
            const sermon = this.sermon(sermonId);
            const result = await this.call<{ paragraphs: Paragraph[] }>(
                'documents.getSermonContent',
                this.content.lang,
                sermon.translationId,
                sermonId,
            );
            this.paragraphs.set(sermonId, result.paragraphs);
        }
        const found = this.paragraphs.get(sermonId)?.find((p) => p.paragraphIndex === paragraph);
        if (!found) throw new Error(`Sermon ${sermonId} has no paragraph ${paragraph}`);
        return found.content;
    }

    private async passage(passage: SermonPassage): Promise<SeededPassage> {
        const paragraphText = await this.paragraphText(passage.sermonId, passage.paragraph);
        const startOffset = withPlainApostrophes(paragraphText).indexOf(
            withPlainApostrophes(passage.phrase),
        );
        if (startOffset < 0) {
            throw new Error(
                `"${passage.phrase}" is not in ${passage.sermonId} §${passage.paragraph}: ${paragraphText.slice(0, 300)}`,
            );
        }
        const endOffset = startOffset + passage.phrase.length;
        return {
            identity: this.identity(passage.sermonId),
            title: this.sermon(passage.sermonId).title,
            phrase: paragraphText.slice(startOffset, endOffset),
            startOffset,
            endOffset,
            paragraphText,
        };
    }

    private async bibleVerse(ref: BibleVerseRef): Promise<BibleBook> {
        const [verse] = await this.call<BibleBook[]>('bible.getBooks', {
            book: ref.bookCode,
            chapter: ref.chapter,
            verse: ref.verse,
        });
        if (!verse) throw new Error(`No Bible verse ${JSON.stringify(ref)}`);
        return verse;
    }

    /**
     * The app files a reading under today's date. Each day is recorded oldest first, then its
     * date row is moved back, so the History page shows several days as a real profile would.
     */
    private async seedHistory(): Promise<void> {
        const days = [...this.content.history].sort((a, b) => b.daysAgo - a.daysAgo);
        for (const day of days) {
            for (const entry of [...day.entries].reverse()) {
                await this.call(
                    'app.addHistoryEntry',
                    this.content.lang,
                    await this.historyEntry(entry),
                );
            }
            this.backdateToday(day);
        }
    }

    /** The title and identity the reading view records for each kind of document. */
    private async historyEntry(entry: HistoryEntrySeed): Promise<HistoryEntryCreateData> {
        const { lang } = this.content;
        if ('sermonId' in entry) {
            return {
                documentTitle: this.sermon(entry.sermonId).title,
                documentIdentity: this.identity(entry.sermonId),
            };
        }
        if ('bible' in entry) {
            const { bookCode, chapter } = entry.bible;
            const verse = await this.bibleVerse({ bookCode, chapter, verse: '1' });
            return {
                documentTitle: bibleTabTitle(verse.bookName, chapter, this.bibleVersion),
                documentIdentity: {
                    documentType: 'bible',
                    bibleBook: bookCode,
                    bibleChapter: chapter,
                    bibleVersionAbbreviation: this.bibleVersion,
                },
            };
        }
        const { bookId, chapter } = entry.book;
        const books = await this.call<BookInfo[]>('books.getBooks', lang);
        const book = books.find((candidate) => candidate.bookId === bookId);
        const chapters = await this.call<BookChapterSummary[]>('books.getChapters', bookId, lang);
        const found = chapters.find((candidate) => candidate.chapter === chapter);
        const heading = found?.label ? `${book?.chapterName} ${found.label} · ` : '';
        return {
            documentTitle: `${heading}${found?.title} — ${book?.title}`,
            documentIdentity: {
                documentType: 'book',
                bookId,
                bookChapter: chapter,
                bookLanguageCode: lang,
            },
        };
    }

    private backdateToday(day: HistoryDaySeed): void {
        const locale = LOCALES[this.content.lang] ?? this.content.lang;
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const target = new Date(today);
        target.setDate(target.getDate() - day.daysAgo);
        const label = target.toLocaleDateString(locale, {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
        });
        const db = new DatabaseSync(
            join(this.app.process.appDataDir, 'databases/wmb-table.sqlite'),
        );
        try {
            const row = db
                .prepare('SELECT id FROM history WHERE milliseconds = ? AND language_code = ?')
                .get(today.getTime(), this.content.lang) as { id: string } | undefined;
            if (!row) throw new Error('The history entry for today was not written');
            db.prepare('UPDATE history SET date = ?, milliseconds = ? WHERE id = ?').run(
                label,
                target.getTime(),
                row.id,
            );
            const items = db
                .prepare(
                    'SELECT id FROM history_items WHERE history_id = ? ORDER BY created_at DESC',
                )
                .all(row.id) as { id: string }[];
            items.forEach((item, index) => {
                const at = readTime(target, day, index);
                const time = at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
                db.prepare(
                    'UPDATE history_items SET date = ?, time = ?, created_at = ? WHERE id = ?',
                ).run(label, time, at.toISOString(), item.id);
            });
        } finally {
            db.close();
        }
    }

    private async seedHighlights(): Promise<void> {
        for (const highlight of this.content.highlights) {
            const passage = await this.passage(highlight.passage);
            await this.call('highlights.create', {
                documentTitle: passage.title,
                documentIdentity: passage.identity,
                paragraphs: [
                    {
                        paragraphIndex: highlight.passage.paragraph,
                        startOffset: passage.startOffset,
                        endOffset: passage.endOffset,
                    },
                ],
                textSnippet: passage.phrase,
                color: HIGHLIGHT_COLORS[highlight.color] ?? highlight.color,
                comment: highlight.comment,
                languageCode: this.content.lang,
            });
        }
    }

    private sermonReference(passage: SermonPassage, phrase: string): DocumentReference {
        return paragraphReference(this.identity(passage.sermonId), passage.paragraph, phrase);
    }

    private bibleReference(verse: BibleBook): DocumentReference {
        return {
            kind: 'tree',
            documentIdentity: {
                documentType: 'bible',
                bibleBook: verse.book,
                bibleChapter: verse.chapter,
                bibleVersionAbbreviation: this.bibleVersion,
            },
            tree: [Number(verse.verse)],
        };
    }

    private async seedSubjects(): Promise<Map<string, string>> {
        const ids = new Map<string, string>();
        for (const subject of [...this.content.subjects].reverse()) {
            const created = await this.call<{ id: string }>('subjects.create', subject.name);
            ids.set(subject.name, created.id);
            for (const item of subject.items) {
                if ('sermon' in item) {
                    const passage = await this.passage(item.sermon);
                    const partial = passage.startOffset > 0 ? '...' : '';
                    await this.call(
                        'subjects.createItem',
                        created.id,
                        passage.title,
                        this.sermonReference(item.sermon, passage.phrase),
                        partial + passage.phrase,
                    );
                    continue;
                }
                const verse = await this.bibleVerse(item.bible);
                await this.call(
                    'subjects.createItem',
                    created.id,
                    `${verse.bookName} ${verse.chapter}`,
                    this.bibleReference(verse),
                    verse.content,
                    { kind: 'bible-verse', bibleVerse: verse },
                );
            }
        }
        return ids;
    }

    private async seedNotes(): Promise<Map<string, string>> {
        const ids = new Map<string, string>();
        for (const note of this.content.notes) {
            const created = await this.call<{ id: string }>('notes.create', note.name);
            await this.call('notes.rename', created.id, note.name);
            const html = await this.linkNoteReferences(created.id, note.html);
            await this.call('notes.updateContent', created.id, html);
            ids.set(note.name, created.id);
        }
        return ids;
    }

    private async linkNoteReferences(noteId: string, html: string): Promise<string> {
        const tokens = [...html.matchAll(/\{\{(sermon|bible|pending):([^|}]*)\|([^}]+)\}\}/g)];
        let linked = html;
        for (const [token, kind, target, label] of tokens) {
            const anchor =
                kind === 'sermon'
                    ? await this.sermonNoteLink(noteId, target, label)
                    : kind === 'bible'
                      ? await this.bibleNoteLink(noteId, target, label)
                      : await this.pendingNoteLink(noteId, label);
            linked = linked.replace(token, anchor);
        }
        return linked;
    }

    private async sermonNoteLink(noteId: string, target: string, label: string): Promise<string> {
        const [sermonId, paragraph] = target.split(':');
        const text = await this.paragraphText(sermonId, Number(paragraph));
        const ref = await this.call<{ id: string }>('notes.createReference', noteId, label);
        await this.call(
            'notes.updateReference',
            ref.id,
            {
                textContent: text,
                documentReference: paragraphReference(
                    this.identity(sermonId),
                    Number(paragraph),
                    text,
                ),
            },
            this.sermon(sermonId).title,
        );
        return sermonAnchor(ref.id, label);
    }

    private async pendingNoteLink(noteId: string, label: string): Promise<string> {
        const ref = await this.call<{ id: string }>('notes.createReference', noteId, label);
        return sermonAnchor(ref.id, label);
    }

    private async bibleNoteLink(noteId: string, target: string, label: string): Promise<string> {
        const [bookCode, chapter, verse] = target.split(':');
        const found = await this.bibleVerse({ bookCode, chapter, verse });
        const ref = await this.call<{ id: string }>('notes.createBibleReference', noteId, label);
        await this.call('notes.addBibleVerse', ref.id, found.id);
        return `<a href="http://w.t/#reference-bible-${ref.id}" title="${escapeHtml(label)}" reference="true" bible="true">${escapeHtml(label)}</a>`;
    }

    private async seedCustomDocuments(): Promise<string[]> {
        const ids: string[] = [];
        for (const document of [...this.content.customDocuments].reverse()) {
            const base64 = buildSimplePdf(document.lines).toString('base64');
            const created = await this.app.evaluate<{ id: string }>(
                `window.api.app.createCustomDocument(${JSON.stringify(document.title)}, {
                    fileName: ${JSON.stringify(document.fileName)},
                    mimeType: 'application/pdf',
                    bytes: Uint8Array.from(atob(${JSON.stringify(base64)}), (c) => c.charCodeAt(0)),
                }, ${JSON.stringify(this.content.lang)})`,
                120_000,
            );
            ids.push(created.id);
        }
        return ids;
    }

    private async seedTabs(): Promise<void> {
        const { lang, mainSermonId, tabSermonIds, bibleTab, bookTab } = this.content;
        const sermonTab = (sermonId: string, active: boolean): DocumentTab => ({
            type: 'sermon',
            title: this.sermon(sermonId).title,
            documentId: sermonId,
            translationId: this.sermon(sermonId).translationId,
            languageCode: lang,
            active,
        });
        const [verse] = await this.call<BibleBook[]>('bible.getBooks', {
            book: bibleTab.bookCode,
            chapter: bibleTab.chapter,
            verse: '1',
        });
        const chapters = await this.call<{ chapter: number; title: string }[]>(
            'books.getChapters',
            bookTab.bookId,
            lang,
        );
        const chapter = chapters.find((c) => c.chapter === bookTab.chapter);
        const tabs: DocumentTab[] = [
            sermonTab(mainSermonId, true),
            ...tabSermonIds.map((id) => sermonTab(id, false)),
            {
                type: 'bible',
                title: bibleTabTitle(verse.bookName, bibleTab.chapter, this.bibleVersion),
                documentId: `${bibleTab.bookCode}:${bibleTab.chapter}`,
                bibleBook: bibleTab.bookCode,
                bibleChapter: bibleTab.chapter,
                bibleVersionAbbreviation: this.bibleVersion,
                active: false,
            },
            {
                type: 'book',
                title: chapter?.title ?? '',
                documentId: `${bookTab.bookId}:${bookTab.chapter}`,
                bookId: bookTab.bookId,
                bookChapter: bookTab.chapter,
                bookLanguageCode: lang,
                active: false,
            },
        ];
        await this.call('documents.saveTabs', lang, tabs);
    }
}

function readTime(day: Date, seed: HistoryDaySeed, index: number): Date {
    const [hours, minutes] = (seed.times[index] ?? seed.times.at(-1) ?? '12:00')
        .split(':')
        .map(Number);
    const at = new Date(day);
    at.setHours(hours, minutes);
    return at;
}

/** Same shapes as the builders in src/shared/types.ts, which Node cannot load directly. */
function bibleTabTitle(bookName: string, chapter: string, version: string): string {
    return `${bookName} ${chapter} (${version.toUpperCase()})`;
}

function sermonIdentity(
    sermonId: string,
    translationId: number,
    languageCode: string,
): SermonDocumentIdentity {
    return { documentType: 'sermon', sermonId, translationId, languageCode };
}

function paragraphReference(
    documentIdentity: SermonDocumentIdentity,
    paragraphIndex: number,
    textSnippet: string,
): ParagraphReference {
    return {
        kind: 'paragraph',
        paragraphIndex,
        languageCode: documentIdentity.languageCode,
        textSnippet,
        documentIdentity,
    };
}

function sermonAnchor(referenceId: string, label: string): string {
    return `<a href="http://w.t/#reference-document-${referenceId}" title="${escapeHtml(label)}" reference="true">${escapeHtml(label)}</a>`;
}

function escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
}
