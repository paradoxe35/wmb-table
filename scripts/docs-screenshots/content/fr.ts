import type { StudyContent } from './types';

const overcome = {
    sermonId: '63-0825M',
    paragraph: 103,
    phrase: 'Jésus nous a dit comment faire. Lui, Il a vaincu.',
};
const light = {
    sermonId: '63-0825M',
    paragraph: 108,
    phrase: 'En effet, les ténèbres ne peuvent pas résister à la lumière.',
};
const greater = {
    sermonId: '63-0825M',
    paragraph: 107,
    phrase: 'Le Dieu qui est en vous est plus grand que celui qui est en lui.',
};
const shell = {
    sermonId: '63-0825M',
    paragraph: 110,
    phrase: 'Il a vaincu sa carapace. Il a vaincu la boue. Il a vaincu les eaux.',
};
const perfectFaith = {
    sermonId: '63-0825E',
    paragraph: 41,
    phrase: 'Donc, la foi est une ferme assurance, et nous comprenons que c’est par elle que toutes ces choses sont faites.',
};
const token = {
    sermonId: '64-0308',
    paragraph: 49,
    phrase: 'Mais si vous n’avez pas ce Signe, vous n’entrerez pas.',
};
const threeThings = {
    sermonId: '65-1204',
    paragraph: 130,
    phrase: 'Un cri de commandement, une voix, une trompette doivent se produire avant que Jésus paraisse.',
};
const seed = {
    sermonId: '62-0318',
    paragraph: 100,
    phrase: 'Maintenant, souvenez-vous, chaque Parole parlée de Dieu est la Semence originelle.',
};
const mystery = {
    sermonId: '63-0728',
    paragraph: 61,
    phrase: 'Tout cela serait un mystère pour la personne qui n’a jamais vu.',
};

export const fr: StudyContent = {
    lang: 'fr',
    mainSermonId: '63-0825M',
    tabSermonIds: ['63-0825E', '65-1204'],
    bibleTab: { bookCode: '62N', chapter: '5' },
    bookTab: { bookId: 1, chapter: 3 },
    stoneChapter: 7,
    selection: greater,
    highlightComment: 'Verset clé pour dimanche : 1 Jean 4.4.',
    inlineSearchWord: 'vaincre',
    searchQuery: 'la foi est une ferme assurance',
    sidebarSermonSearch: 'foi',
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
        { passage: overcome, color: 'yellow', comment: 'À relire dimanche avec 1 Jean 5.4.' },
        { passage: light, color: 'green' },
        {
            passage: shell,
            color: 'yellow',
            comment: 'Image de la naissance : la vie brise sa coquille.',
        },
        {
            passage: perfectFaith,
            color: 'blue',
            comment: 'Même définition qu’Hébreux 11.1 : la foi est une ferme assurance.',
        },
        { passage: token, color: 'pink', comment: 'Exode 12.13 : le sang est le signe.' },
        {
            passage: threeThings,
            color: 'orange',
            comment: 'Un cri, une voix, une trompette (1 Thessaloniciens 4.16).',
        },
        { passage: seed, color: 'purple' },
        { passage: mystery, color: 'yellow' },
    ],
    subjects: [
        {
            name: 'La foi',
            items: [
                { sermon: perfectFaith },
                { bible: { bookCode: '58N', chapter: '11', verse: '1' } },
                { sermon: overcome },
            ],
        },
        {
            name: 'Le Saint-Esprit',
            items: [
                { bible: { bookCode: '44N', chapter: '2', verse: '38' } },
                { bible: { bookCode: '43N', chapter: '14', verse: '16' } },
            ],
        },
        {
            name: 'La seconde venue',
            items: [
                { sermon: threeThings },
                { bible: { bookCode: '52N', chapter: '4', verse: '16' } },
            ],
        },
        { name: 'La Parole parlée', items: [{ sermon: seed }] },
    ],
    openSubject: 'La foi',
    notes: [
        {
            name: 'Préparation : La foi qui vainc',
            html: [
                '<h2>La foi qui vainc</h2>',
                '<p><strong>Texte :</strong> {{bible:62N:5:4|1 Jean 5.4}} — « la victoire qui triomphe du monde, c’est notre foi ».</p>',
                '<h3>1. Ce que veut dire vaincre</h3>',
                '<p>Frère Branham explique que vaincre, c’est supporter l’épreuve, comme Jésus l’a fait au milieu de Ses ennemis ({{sermon:63-0825M:103|Comment puis-je vaincre ? §103}}).</p>',
                '<h3>2. Une ferme assurance</h3>',
                '<p>La foi n’est pas de l’imagination : c’est une ferme assurance ({{bible:58N:11:1|Hébreux 11.1}} ; {{sermon:63-0825E:41|La Foi parfaite §41}}).</p>',
                '<h3>3. La promesse au vainqueur</h3>',
                '<p>Celui qui vaincra sera assis avec Lui sur Son trône ({{bible:66N:3:21|Apocalypse 3.21}}).</p>',
                '<h3>4. Plus grand que celui qui est dans le monde</h3>',
                '<p>{{pending:|Le Dieu qui est en vous}} est plus grand que le dieu de ce monde, comme les ténèbres ne peuvent pas résister à la lumière.</p>',
                '<p><em>Cantique d’ouverture : « Crois seulement ».</em></p>',
            ].join(''),
        },
        {
            name: 'Étude : Les sept âges de l’Église',
            html: '<h2>Les sept âges de l’Église</h2><p>Lire le chapitre 3 de l’Exposé : l’âge d’Éphèse et son messager, saint Paul.</p><ul><li>Éphèse</li><li>Smyrne</li><li>Pergame</li></ul>',
        },
        {
            name: 'Réunion de prière — jeudi',
            html: '<h2>Réunion de prière</h2><p>Prier pour les malades de l’assemblée et pour la convention de Pâques.</p>',
        },
        {
            name: 'Culte de dimanche : Le Signe',
            html: '<h2>Le Signe</h2><p>« Quand Je verrai le sang, Je passerai par-dessus vous » ({{sermon:64-0308:49|Le Signe §49}}).</p>',
        },
    ],
    openNote: 'Préparation : La foi qui vainc',
    noteSelection: 'supporter l’épreuve',
    customDocuments: [
        {
            title: 'Plan : La foi qui vainc',
            fileName: 'plan-la-foi-qui-vainc.pdf',
            lines: [
                'La foi qui vainc',
                'Texte : 1 Jean 5.4',
                '1. Ce que veut dire vaincre : supporter l’épreuve.',
                '2. La foi est une ferme assurance (Hébreux 11.1).',
                '3. La promesse au vainqueur (Apocalypse 3.21).',
            ],
        },
        {
            title: 'Convention de Pâques',
            fileName: 'programme-convention-paques.pdf',
            lines: [
                'Convention de Pâques',
                'Vendredi soir : louange et prière.',
                'Samedi : enseignement sur les sept âges de l’Église.',
                'Dimanche : culte de communion.',
            ],
        },
        {
            title: 'Les sept sceaux',
            fileName: 'ecole-du-dimanche-sept-sceaux.pdf',
            lines: [
                'Les sept sceaux',
                'Leçon 1 : Le premier sceau (Apocalypse 6.1-2).',
                'Leçon 2 : Le cavalier sur le cheval blanc.',
            ],
        },
    ],
    chat: {
        question:
            'Que dit Frère Branham sur la foi qui vainc le monde ? Donne-moi quelques passages et un verset pour ma prédication de dimanche.',
        title: 'La foi qui vainc le monde',
        otherTitles: ['Les trois étapes de l’Enlèvement', 'Le Signe et le sang', 'L’âge d’Éphèse'],
        sermonSearchQuery: 'vaincre',
        searchQuery: 'ferme assurance',
        bookSearchQuery: 'vaincra',
        bookId: 1,
        documentSearchQuery: 'vaincre',
        passages: [overcome, perfectFaith],
        verse: { bookCode: '62N', chapter: '5', verse: '4' },
        subjectName: 'La foi',
        noteName: 'Préparation : La foi qui vainc',
        answer: [
            'Voici quelques passages pour préparer votre prédication sur **la foi qui vainc le monde**.',
            '',
            '### Ce que veut dire vaincre',
            '',
            'Dans *Comment puis-je vaincre ?*, Frère Branham explique que vaincre, c’est « supporter l’épreuve », comme Jésus l’a fait au milieu de tous Ses ennemis {sermon1}.',
            '',
            '### La foi est une ferme assurance',
            '',
            'Dans *La Foi parfaite*, il rappelle que la foi n’est pas de l’imagination, mais une ferme assurance {sermon2}.',
            '',
            '### Le verset',
            '',
            '> « Tout ce qui est né de Dieu triomphe du monde ; et la victoire qui triomphe du monde, c’est notre foi. » {bible}',
            '',
            'L’*Exposé des sept âges de l’Église* parle aussi de la récompense promise au vainqueur {book}, et votre plan de message reprend ces trois points {doc}.',
            '',
            'J’ai ajouté 1 Jean 5.4 à votre sujet **La foi** et un résumé à votre note **Préparation : La foi qui vainc**.',
        ].join('\n'),
        appendToNote:
            '## Passages trouvés avec l’assistant\n\n- Comment puis-je vaincre ? §103 : vaincre, c’est supporter l’épreuve.\n- La Foi parfaite §41 : la foi est une ferme assurance.',
    },
};
