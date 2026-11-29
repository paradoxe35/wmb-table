import type { BookChapterContent, BookChapterSummary, BookSummary } from '@shared/books.types';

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
