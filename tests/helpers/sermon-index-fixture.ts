import { mkdirSync } from 'node:fs';
import {
    Document,
    FilterStatic,
    Index,
    SchemaBuilder,
    TextAnalyzerBuilder,
    TokenizerStatic,
} from '@pngwasi/node-tantivy-binding';

export interface SermonLineFixture {
    sermonDate: number;
    paragraphIndex: number;
    content: string;
    translationId?: number;
}

/** Writes a small sermon index with the same schema as the published language packs. */
export function writeSermonIndex(
    dir: string,
    langCode: string,
    stemmer: string,
    translationId: number,
    lines: SermonLineFixture[],
): void {
    mkdirSync(dir, { recursive: true });
    const stemTokenizer = `${langCode}_stem`;
    const builder = new SchemaBuilder();
    builder.addIntegerField('sermon_date', { stored: true, indexed: true, fast: true });
    builder.addUnsignedField('line_index', { stored: true, indexed: true, fast: true });
    builder.addUnsignedField('paragraph_index', { stored: true, indexed: false, fast: true });
    builder.addUnsignedField('translation_id', { stored: true, indexed: true, fast: true });
    builder.addTextField('stemmed_content', {
        stored: true,
        indexOption: 'position',
        tokenizerName: stemTokenizer,
    });
    builder.addTextField('unstemmed_content', { stored: true, indexOption: 'position' });
    const index = new Index(builder.build(), dir, false);
    index.registerTokenizer(
        stemTokenizer,
        new TextAnalyzerBuilder(TokenizerStatic.simple())
            .filter(FilterStatic.lowercase())
            .filter(FilterStatic.stemmer(stemmer))
            .build(),
    );
    const writer = index.writer(15_000_000, 1);
    lines.forEach((line, lineIndex) => {
        const doc = new Document();
        doc.addInteger('sermon_date', line.sermonDate);
        doc.addUnsigned('line_index', lineIndex);
        doc.addUnsigned('paragraph_index', line.paragraphIndex);
        doc.addUnsigned('translation_id', line.translationId ?? translationId);
        doc.addText('stemmed_content', line.content);
        doc.addText('unstemmed_content', line.content);
        writer.addDocument(doc);
    });
    writer.commit();
    writer.waitMergingThreads();
}
