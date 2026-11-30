import type { StudyContent } from './types';

const overcome = {
    sermonId: '63-0825M',
    paragraph: 103,
    phrase: 'Jesus told us how to do it. He overcome.',
};
const light = {
    sermonId: '63-0825M',
    paragraph: 108,
    phrase: 'Now, darkness cannot stand in the presence of light.',
};
const greater = {
    sermonId: '63-0825M',
    paragraph: 107,
    phrase: 'The God that’s in you is greater than the one that’s in him.',
};
const shell = {
    sermonId: '63-0825M',
    paragraph: 110,
    phrase: 'It overcome the shell. It overcome the mud. It overcome the waters.',
};
const perfectFaith = {
    sermonId: '63-0825E',
    paragraph: 41,
    phrase: 'Now, faith is the substance, and by it, we understand, all of those things are done.',
};
const token = {
    sermonId: '64-0308',
    paragraph: 49,
    phrase: 'Now if you haven’t got that Token, you’ll not be coming in.',
};
const threeThings = {
    sermonId: '65-1204',
    paragraph: 130,
    phrase: 'A shout, a voice, a trumpet, has to happen before Jesus appears.',
};
const seed = {
    sermonId: '62-0318',
    paragraph: 100,
    phrase: 'Now, remember, every spoken Word of God is the original Seed.',
};
const mystery = {
    sermonId: '63-0728',
    paragraph: 61,
    phrase: 'It’d be all a mystery to that person who never could see.',
};

export const en: StudyContent = {
    lang: 'en',
    mainSermonId: '63-0825M',
    tabSermonIds: ['63-0825E', '65-1204'],
    bibleTab: { bookCode: '62N', chapter: '5' },
    bookTab: { bookId: 1, chapter: 3 },
    stoneChapter: 7,
    selection: greater,
    highlightComment: 'Key verse for Sunday: 1 John 4:4.',
    inlineSearchWord: 'overcome',
    searchQuery: 'faith is the substance',
    sidebarSermonSearch: 'faith',
    history: [
        {
            daysAgo: 0,
            entries: [
                { sermonId: '63-0825M' },
                { bible: { bookCode: '62N', chapter: '5' } },
                { sermonId: '63-0825E' },
                { book: { bookId: 1, chapter: 3 } },
                { sermonId: '65-1204' },
            ],
            times: ['09:40', '09:15', '08:50', '08:20', '07:55'],
        },
        {
            daysAgo: 1,
            entries: [{ sermonId: '63-0318' }, { sermonId: '62-0318' }],
            times: ['21:05', '20:30'],
        },
        {
            daysAgo: 3,
            entries: [{ sermonId: '63-0728' }, { sermonId: '65-1126' }],
            times: ['18:20', '17:45'],
        },
        { daysAgo: 6, entries: [{ sermonId: '64-0308' }], times: ['07:30'] },
    ],
    highlights: [
        { passage: overcome, color: 'yellow', comment: 'Read again on Sunday with 1 John 5:4.' },
        { passage: light, color: 'green' },
        {
            passage: shell,
            color: 'yellow',
            comment: 'Picture of the new birth: the life breaks through its shell.',
        },
        {
            passage: perfectFaith,
            color: 'blue',
            comment: 'Same as Hebrews 11:1: faith is the substance.',
        },
        { passage: token, color: 'pink', comment: 'Exodus 12:13: the blood is the token.' },
        {
            passage: threeThings,
            color: 'orange',
            comment: 'A shout, a voice, a trumpet (1 Thessalonians 4:16).',
        },
        { passage: seed, color: 'purple' },
        { passage: mystery, color: 'yellow' },
    ],
    subjects: [
        {
            name: 'Faith',
            items: [
                { sermon: perfectFaith },
                { bible: { bookCode: '58N', chapter: '11', verse: '1' } },
                { sermon: overcome },
            ],
        },
        {
            name: 'The Holy Spirit',
            items: [
                { bible: { bookCode: '44N', chapter: '2', verse: '38' } },
                { bible: { bookCode: '43N', chapter: '14', verse: '16' } },
            ],
        },
        {
            name: 'The Second Coming',
            items: [
                { sermon: threeThings },
                { bible: { bookCode: '52N', chapter: '4', verse: '16' } },
            ],
        },
        { name: 'The Spoken Word', items: [{ sermon: seed }] },
    ],
    openSubject: 'Faith',
    notes: [
        {
            name: 'Sermon prep: The Faith That Overcomes',
            html: [
                '<h2>The Faith That Overcomes</h2>',
                '<p><strong>Text:</strong> {{bible:62N:5:4|1 John 5:4}}: “this is the victory that overcometh the world, even our faith.”</p>',
                '<h3>1. What it means to overcome</h3>',
                '<p>Brother Branham explains that to overcome means to stand the test, as Jesus did in the midst of all His enemies ({{sermon:63-0825M:103|How Can I Overcome? §103}}).</p>',
                '<h3>2. Faith is the substance</h3>',
                '<p>Faith is not an imagination: it is a substance ({{bible:58N:11:1|Hebrews 11:1}}; {{sermon:63-0825E:41|Perfect Faith §41}}).</p>',
                '<h3>3. The promise to the overcomer</h3>',
                '<p>He that overcometh will sit with Him in His throne ({{bible:66N:3:21|Revelation 3:21}}).</p>',
                '<h3>4. Greater than he that is in the world</h3>',
                '<p>{{pending:|The God that is in you}} is greater than the god of this world, just as darkness cannot stand in the presence of light.</p>',
                '<p><em>Opening hymn: “Only Believe”.</em></p>',
            ].join(''),
        },
        {
            name: 'Study: The Seven Church Ages',
            html: '<h2>The Seven Church Ages</h2><p>Read chapter 3 of the Exposition: the Ephesian Church Age and its messenger, Saint Paul.</p><ul><li>Ephesus</li><li>Smyrna</li><li>Pergamos</li></ul>',
        },
        {
            name: 'Prayer meeting: Thursday',
            html: '<h2>Prayer meeting</h2><p>Pray for the sick in the church and for the Easter convention.</p>',
        },
        {
            name: 'Sunday service: The Token',
            html: '<h2>The Token</h2><p>“When I see the blood, I’ll pass over you” ({{sermon:64-0308:49|The Token §49}}).</p>',
        },
    ],
    openNote: 'Sermon prep: The Faith That Overcomes',
    noteSelection: 'stand the test',
    customDocuments: [
        {
            title: 'Outline: The Faith That Overcomes',
            fileName: 'outline-the-faith-that-overcomes.pdf',
            lines: [
                'The Faith That Overcomes',
                'Text: 1 John 5:4',
                '1. What it means to overcome: to stand the test.',
                '2. Faith is the substance (Hebrews 11:1).',
                '3. The promise to the overcomer (Revelation 3:21).',
            ],
        },
        {
            title: 'Easter Convention',
            fileName: 'easter-convention-program.pdf',
            lines: [
                'Easter Convention',
                'Friday evening: worship and prayer.',
                'Saturday: teaching on the Seven Church Ages.',
                'Sunday: communion service.',
            ],
        },
        {
            title: 'The Seven Seals',
            fileName: 'sunday-school-seven-seals.pdf',
            lines: [
                'The Seven Seals',
                'Lesson 1: The First Seal (Revelation 6:1-2).',
                'Lesson 2: The rider on the white horse.',
            ],
        },
    ],
    chat: {
        question:
            'What does Brother Branham say about the faith that overcomes the world? Give me a few passages and a verse for my sermon on Sunday.',
        title: 'The faith that overcomes the world',
        otherTitles: [
            'The three stages of the Rapture',
            'The Token and the blood',
            'The Ephesian Church Age',
        ],
        sermonSearchQuery: 'overcome',
        searchQuery: 'faith is the substance',
        bookSearchQuery: 'overcometh',
        bookId: 1,
        documentSearchQuery: 'overcome',
        passages: [overcome, perfectFaith],
        verse: { bookCode: '62N', chapter: '5', verse: '4' },
        subjectName: 'Faith',
        noteName: 'Sermon prep: The Faith That Overcomes',
        answer: [
            'Here are a few passages to help you prepare your sermon on **the faith that overcomes the world**.',
            '',
            '### What it means to overcome',
            '',
            'In *How Can I Overcome?*, Brother Branham explains that to overcome means “to stand the test,” as Jesus did amidst all of His enemies {sermon1}.',
            '',
            '### Faith is the substance',
            '',
            'In *Perfect Faith*, he reminds us that faith is not an imagination, but a substance {sermon2}.',
            '',
            '### The verse',
            '',
            '> “For whatsoever is born of God overcometh the world: and this is the victory that overcometh the world, even our faith.” {bible}',
            '',
            'The *Exposition of the Seven Church Ages* also speaks of the reward promised to him that overcometh {book}, and your sermon outline follows these three points {doc}.',
            '',
            'I added 1 John 5:4 to your subject **Faith** and a summary to your note **Sermon prep: The Faith That Overcomes**.',
        ].join('\n'),
        appendToNote:
            '## Passages found with the Assistant\n\n- How Can I Overcome? §103: to overcome means to stand the test.\n- Perfect Faith §41: faith is the substance.',
    },
};
