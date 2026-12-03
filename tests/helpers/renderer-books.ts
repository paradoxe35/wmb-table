import type {
    BookChapterContent,
    BookChapterSummary,
    BookLineReference,
    BookSummary,
} from '@shared/books.types';

export const CHURCH_AGES_FR: BookSummary = {
    bookId: 1,
    slug: 'church-ages',
    title: 'Exposé Des Sept Âges De L’Église',
    languageCode: 'fr',
    chapterName: 'Chapitre',
    shortChapterName: null,
    chapterCount: 11,
    isFallback: false,
    pack: {
        languageCode: 'fr',
        fileName: 'index-books-fr.zip',
        fileSize: 12247368,
        installed: true,
        updateAvailable: false,
    },
};

export const STONES_EN_FALLBACK: BookSummary = {
    bookId: 2,
    slug: 'spiritual-building-stones',
    title: 'Spiritual Building Stones',
    languageCode: 'en',
    chapterName: 'Spiritual Building Stone',
    shortChapterName: 'Stone',
    chapterCount: 221,
    isFallback: true,
    pack: {
        languageCode: 'en',
        fileName: 'index-books-en.zip',
        fileSize: 7235174,
        installed: true,
        updateAvailable: false,
    },
};

export const CHURCH_AGES_CHAPTERS: BookChapterSummary[] = [
    { chapter: 0, label: '', title: 'Introduction', sections: [] },
    { chapter: 1, label: '1', title: 'La Révélation De Jésus-Christ', sections: [] },
    { chapter: 2, label: '2', title: 'La Vision De Patmos', sections: [] },
    {
        chapter: 3,
        label: '3',
        title: 'L’Âge De L’Église D’Éphèse',
        sections: [
            { lineIndex: 2, title: 'Le Message À L’Âge De L’Église D’Éphèse' },
            { lineIndex: 4, title: 'La Semence Du Nicolaïsme' },
        ],
    },
    { chapter: 10, label: '10', title: 'Résumé Des Âges', sections: [] },
    { chapter: 13, label: '13', title: 'Chapitre Treize', sections: [] },
];

export const CHAPTER_THREE: BookChapterContent = {
    book: CHURCH_AGES_FR,
    chapter: CHURCH_AGES_CHAPTERS[3],
    paragraphs: [
        { lineIndex: 1, kind: 'text', content: 'Une *vraie* Église et une ^fausse Église.^' },
        { lineIndex: 2, kind: 'heading', content: 'Le Message À L’Âge De L’Église D’Éphèse' },
        {
            lineIndex: 3,
            kind: 'epigraph',
            content: '^Apocalypse 2.1 « Écris à l’ange de l’Église d’Éphèse »^',
        },
        { lineIndex: 4, kind: 'heading', content: 'La Semence Du Nicolaïsme' },
        {
            lineIndex: 5,
            kind: 'text',
            content: 'Il l’a dit. ~[Le Quatrième Sceau - 63-0321]~ Voir ~[Inconnu - 99-0101]~.',
        },
    ],
};

const pageRef = (page: string, extra: Partial<BookLineReference> = {}): BookLineReference => ({
    page,
    pageStart: false,
    pageBreaks: [],
    footnotes: [],
    ...extra,
});

/** Chapter 3 as the edition prints it: from p. 66, turning to p. 67 before "fausse". */
export const CHAPTER_THREE_PRINTED: BookChapterContent = {
    ...CHAPTER_THREE,
    chapter: {
        ...CHAPTER_THREE.chapter,
        pdf: { displayNumber: '3', startPage: '66', endPage: '67' },
    },
    references: { displayNumber: '3', startPage: '66', endPage: '67', notes: [] },
    paragraphs: CHAPTER_THREE.paragraphs.map((paragraph) => ({
        ...paragraph,
        reference:
            paragraph.lineIndex === 1
                ? pageRef('66', {
                      pageStart: true,
                      pageBreaks: [{ offset: 'Une vraie Église et une '.length, page: '67' }],
                  })
                : pageRef('67'),
    })),
};

const STONE_EXCERPT = 'Il l’a dit. ~[Le Quatrième Sceau - 63-0321]~ Voir ~[Inconnu - 99-0101]~.';
const STONE_EXCERPT_PLAIN = 'Il l’a dit. [Le Quatrième Sceau - 63-0321] Voir [Inconnu - 99-0101].';

export const STONE_CHAPTERS: BookChapterSummary[] = [
    { chapter: 60, label: '62', title: 'The Trumpets', sections: [], pdf: { displayNumber: '62' } },
];

/** Stone 62 with footnote [4] on its first citation and [5] after its last word. */
export const STONE_62: BookChapterContent = {
    book: { ...STONES_EN_FALLBACK, languageCode: 'en' },
    chapter: STONE_CHAPTERS[0],
    references: {
        displayNumber: '62',
        notes: [
            {
                n: 4,
                title: 'Le Quatrième Sceau',
                date: '63-0321',
                location: 'par. 23',
                raw: '“Le Quatrième Sceau” (63-0321), par. 23',
                sermonId: '63-0321',
                paragraph: 23,
            },
            { n: 5, title: 'Unknown', date: null, location: null, raw: '“Unknown”, pg. 44' },
        ],
    },
    paragraphs: [
        {
            lineIndex: 1,
            kind: 'text',
            content: STONE_EXCERPT,
            reference: pageRef('1', {
                pageStart: true,
                footnotes: [
                    {
                        n: 4,
                        start: STONE_EXCERPT_PLAIN.indexOf('[Le'),
                        end: STONE_EXCERPT_PLAIN.indexOf(' Voir'),
                    },
                    { n: 5, start: STONE_EXCERPT_PLAIN.length, end: STONE_EXCERPT_PLAIN.length },
                ],
            }),
        },
    ],
};
