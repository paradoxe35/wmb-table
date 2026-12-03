/**
 * Everything a pastor's study profile holds, in one page language. Sermons are named by their
 * id and paragraph number, the Bible by book code ("62N" is 1 John), so only the words a user
 * would write themselves (notes, comments, questions) need translating.
 */

export interface SermonPassage {
    sermonId: string;
    paragraph: number;
    /** A sentence of that paragraph, copied as written in this language's translation. */
    phrase: string;
}

export interface BibleVerseRef {
    bookCode: string;
    chapter: string;
    verse: string;
}

export interface HighlightSeed {
    passage: SermonPassage;
    /** One of the app's highlight colours: yellow, green, blue, pink, orange or purple. */
    color: string;
    comment?: string;
}

export type SubjectItemSeed = { sermon: SermonPassage } | { bible: BibleVerseRef };

export interface SubjectSeed {
    name: string;
    items: SubjectItemSeed[];
}

/**
 * Note bodies are HTML. `{{sermon:<sermonId>:<paragraph>|<label>}}` and
 * `{{bible:<bookCode>:<chapter>:<verse>|<label>}}` become the note's reference links;
 * `{{pending:|<label>}}` a sermon reference still waiting for its passage.
 */
export interface NoteSeed {
    name: string;
    html: string;
}

export interface CustomDocumentSeed {
    title: string;
    fileName: string;
    lines: string[];
}

export type HistoryEntrySeed =
    | { sermonId: string }
    | { bible: { bookCode: string; chapter: string } }
    | { book: { bookId: number; chapter: number } };

export interface HistoryDaySeed {
    daysAgo: number;
    /** Newest first. */
    entries: HistoryEntrySeed[];
    /** "HH:MM" read times, newest first. */
    times: string[];
}

export interface ChatSeed {
    /** The conversation shown in the Assistant screenshots. */
    question: string;
    title: string;
    /** Earlier conversations listed on the left. */
    otherTitles: string[];
    /** What the assistant searches for, in this language. */
    sermonSearchQuery: string;
    searchQuery: string;
    bookSearchQuery: string;
    /** The book the answer cites (1: the Church Ages, 2: the Building Stones). */
    bookId: number;
    documentSearchQuery: string;
    /** The translation the assistant reads when the library has several (the one with audio). */
    translationId?: number;
    /** The two sermon paragraphs the answer quotes, in the answer's order. */
    passages: [SermonPassage, SermonPassage];
    verse: BibleVerseRef;
    subjectName: string;
    noteName: string;
    /** The answer; `{sermon1}`, `{sermon2}`, `{bible}`, `{book}` and `{doc}` become reference links. */
    answer: string;
    appendToNote: string;
}

export interface StudyContent {
    lang: string;
    /** A Bible to download (its abbreviation) when the app bundles none in this language. */
    bibleVersion?: string;
    /** The sermon open in the reading screenshots. */
    mainSermonId: string;
    /** Opened as further tabs, in this order. */
    tabSermonIds: string[];
    bibleTab: { bookCode: string; chapter: string };
    bookTab: { bookId: number; chapter: number };
    /** A Building Stone (its `chapter` value) with footnoted citations and a Reference list. */
    stoneChapter: number;
    /** Selected and right-clicked in the reading view. */
    selection: SermonPassage;
    /** Typed in the Highlight window for the selection. */
    highlightComment: string;
    /** Word searched in the open sermon. */
    inlineSearchWord: string;
    /** Query typed on the Search page, with the sermon corpus. */
    searchQuery: string;
    /** Typed in the right column's sermon search. */
    sidebarSermonSearch: string;
    history: HistoryDaySeed[];
    highlights: HighlightSeed[];
    subjects: SubjectSeed[];
    /** The subject shown open on the Subjects page. */
    openSubject: string;
    notes: NoteSeed[];
    /** The note shown in the editor screenshots. */
    openNote: string;
    /** Words of the open note selected to make a reference. */
    noteSelection: string;
    customDocuments: CustomDocumentSeed[];
    chat: ChatSeed;
}
