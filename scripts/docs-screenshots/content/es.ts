import type { StudyContent } from './types';

const overcome = {
    sermonId: '63-0825M',
    paragraph: 103,
    phrase: 'Jesús nos dijo cómo hacerlo; Él venció.',
};
const light = {
    sermonId: '63-0825M',
    paragraph: 108,
    phrase: 'Ahora, las tinieblas no pueden estar en la presencia de la luz.',
};
const greater = {
    sermonId: '63-0825M',
    paragraph: 107,
    phrase: 'El Dios que está en Ud. es más grande que el que está en él.',
};
const shell = {
    sermonId: '63-0825M',
    paragraph: 110,
    phrase: 'Venció la cáscara; venció el lodo; venció las aguas.',
};
const perfectFaith = {
    sermonId: '63-0825E',
    paragraph: 41,
    phrase: 'Ahora, fe es la sustancia, y por ella, entendemos que todas esas cosas son hechas.',
};
const token = {
    sermonId: '64-0308',
    paragraph: 49,
    phrase: 'Ahora, si Ud. no tiene esa Señal, Ud. no entrará.',
};
const threeThings = {
    sermonId: '65-1204',
    paragraph: 130,
    phrase: 'Una aclamación, una voz, una trompeta; tienen que acontecer antes que Jesús aparezca.',
};
const seed = {
    sermonId: '62-0318',
    paragraph: 100,
    phrase: 'Ahora, recuerden, toda Palabra hablada de Dios es la Simiente original.',
};
const simplicity = {
    sermonId: '63-0317M',
    paragraph: 170,
    phrase: '¡Qué Dios es éste, desenvolviéndose en simplicidad!',
};

export const es: StudyContent = {
    lang: 'es',
    bibleVersion: 'rv1909',
    mainSermonId: '63-0825M',
    tabSermonIds: ['63-0825E', '65-1204'],
    bibleTab: { bookCode: '62N', chapter: '5' },
    bookTab: { bookId: 1, chapter: 3 },
    stoneChapter: 7,
    selection: greater,
    highlightComment: 'Versículo clave para el domingo: 1 Juan 4:4.',
    inlineSearchWord: 'vencer',
    searchQuery: 'fe es la sustancia',
    sidebarSermonSearch: 'fe',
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
            entries: [{ sermonId: '63-0317M' }, { sermonId: '65-1126' }],
            times: ['18:20', '17:45'],
        },
        { daysAgo: 6, entries: [{ sermonId: '64-0308' }], times: ['07:30'] },
    ],
    highlights: [
        {
            passage: overcome,
            color: 'yellow',
            comment: 'Volver a leerlo el domingo junto con 1 Juan 5:4.',
        },
        { passage: light, color: 'green' },
        {
            passage: shell,
            color: 'yellow',
            comment: 'Imagen del nuevo nacimiento: la vida rompe la cáscara.',
        },
        {
            passage: perfectFaith,
            color: 'blue',
            comment: 'La misma definición de Hebreos 11:1: la fe es la sustancia.',
        },
        { passage: token, color: 'pink', comment: 'Éxodo 12:13: la sangre es la señal.' },
        {
            passage: threeThings,
            color: 'orange',
            comment: 'Aclamación, voz y trompeta (1 Tesalonicenses 4:16).',
        },
        { passage: seed, color: 'purple' },
        { passage: simplicity, color: 'yellow' },
    ],
    subjects: [
        {
            name: 'La fe',
            items: [
                { sermon: perfectFaith },
                { bible: { bookCode: '58N', chapter: '11', verse: '1' } },
                { sermon: overcome },
            ],
        },
        {
            name: 'El Espíritu Santo',
            items: [
                { bible: { bookCode: '44N', chapter: '2', verse: '38' } },
                { bible: { bookCode: '43N', chapter: '14', verse: '16' } },
            ],
        },
        {
            name: 'La segunda venida',
            items: [
                { sermon: threeThings },
                { bible: { bookCode: '52N', chapter: '4', verse: '16' } },
            ],
        },
        { name: 'La Palabra hablada', items: [{ sermon: seed }] },
    ],
    openSubject: 'La fe',
    notes: [
        {
            name: 'Preparación: La fe que vence',
            html: [
                '<h2>La fe que vence</h2>',
                '<p><strong>Texto:</strong> {{bible:62N:5:4|1 Juan 5:4}} — «esta es la victoria que vence al mundo, nuestra fe».</p>',
                '<h3>1. Qué significa vencer</h3>',
                '<p>El hermano Branham explica que vencer es soportar la prueba, como lo hizo Jesús en medio de todos Sus enemigos ({{sermon:63-0825M:103|¿Cómo Puedo Vencer? §103}}).</p>',
                '<h3>2. La fe es la sustancia</h3>',
                '<p>La fe no es imaginación: es una sustancia ({{bible:58N:11:1|Hebreos 11:1}}; {{sermon:63-0825E:41|La Fe Perfecta §41}}).</p>',
                '<h3>3. La promesa al vencedor</h3>',
                '<p>Al que venciere, Él le dará que se siente con Él en Su trono ({{bible:66N:3:21|Apocalipsis 3:21}}).</p>',
                '<h3>4. Mayor que el que está en el mundo</h3>',
                '<p>{{pending:|El Dios que está en Ud.}} es más grande que el dios de este mundo, así como las tinieblas no pueden estar en la presencia de la luz.</p>',
                '<p><em>Himno de apertura: «Solo creed».</em></p>',
            ].join(''),
        },
        {
            name: 'Estudio: Las siete edades de la Iglesia',
            html: '<h2>Las siete edades de la Iglesia</h2><p>Leer el capítulo 3 de la Exposición: la edad de Éfeso y su mensajero, el apóstol Pablo.</p><ul><li>Éfeso</li><li>Esmirna</li><li>Pérgamo</li></ul>',
        },
        {
            name: 'Reunión de oración — jueves',
            html: '<h2>Reunión de oración</h2><p>Orar por los enfermos de la congregación y por la convención de Semana Santa.</p>',
        },
        {
            name: 'Culto del domingo: La Señal',
            html: '<h2>La Señal</h2><p>«Cuando Yo vea la sangre, pasaré de vosotros» ({{sermon:64-0308:49|La Señal §49}}).</p>',
        },
    ],
    openNote: 'Preparación: La fe que vence',
    noteSelection: 'soportar la prueba',
    customDocuments: [
        {
            title: 'Bosquejo: La fe que vence',
            fileName: 'bosquejo-la-fe-que-vence.pdf',
            lines: [
                'La fe que vence',
                'Texto: 1 Juan 5:4',
                '1. Qué significa vencer: soportar la prueba.',
                '2. La fe es la sustancia (Hebreos 11:1).',
                '3. La promesa al vencedor (Apocalipsis 3:21).',
            ],
        },
        {
            title: 'Convención de Semana Santa',
            fileName: 'programa-convencion-semana-santa.pdf',
            lines: [
                'Convención de Semana Santa',
                'Viernes por la noche: alabanza y oración.',
                'Sábado: enseñanza sobre las siete edades de la Iglesia.',
                'Domingo: culto de santa cena.',
            ],
        },
        {
            title: 'Los siete sellos',
            fileName: 'escuela-dominical-siete-sellos.pdf',
            lines: [
                'Los siete sellos',
                'Lección 1: El primer sello (Apocalipsis 6:1-2).',
                'Lección 2: El jinete del caballo blanco.',
            ],
        },
    ],
    chat: {
        question:
            '¿Qué dice el hermano Branham sobre la fe que vence al mundo? Dame algunos pasajes y un versículo para mi predicación del domingo.',
        title: 'La fe que vence al mundo',
        otherTitles: ['Las tres etapas del Rapto', 'La Señal y la sangre', 'La edad de Éfeso'],
        sermonSearchQuery: 'vencer',
        searchQuery: 'fe es la sustancia',
        bookSearchQuery: 'venciere',
        bookId: 1,
        documentSearchQuery: 'vencer',
        translationId: 2,
        passages: [overcome, perfectFaith],
        verse: { bookCode: '62N', chapter: '5', verse: '4' },
        subjectName: 'La fe',
        noteName: 'Preparación: La fe que vence',
        answer: [
            'Aquí tiene algunos pasajes para preparar su predicación sobre **la fe que vence al mundo**.',
            '',
            '### Qué significa vencer',
            '',
            'En *¿Cómo Puedo Vencer?*, el hermano Branham explica que vencer significa «soportar la prueba», como lo hizo Jesús en medio de todos Sus enemigos {sermon1}.',
            '',
            '### La fe es la sustancia',
            '',
            'En *La Fe Perfecta*, recuerda que la fe no es imaginación, sino una sustancia {sermon2}.',
            '',
            '### El versículo',
            '',
            '> «Porque todo aquello que es nacido de Dios vence al mundo: y esta es la victoria que vence al mundo, nuestra fe.» {bible}',
            '',
            '*Una Exposición de las Siete Edades de la Iglesia* también habla de la recompensa prometida al que venciere {book}, y su bosquejo del mensaje retoma estos tres puntos {doc}.',
            '',
            'Agregué 1 Juan 5:4 a su tema **La fe** y un resumen a su nota **Preparación: La fe que vence**.',
        ].join('\n'),
        appendToNote:
            '## Pasajes encontrados con el asistente\n\n- ¿Cómo Puedo Vencer? §103: vencer es soportar la prueba.\n- La Fe Perfecta §41: la fe es la sustancia.',
    },
};
