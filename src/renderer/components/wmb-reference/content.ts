import type { BibleBook } from '@shared/types';

/**
 * Display-ready reference content. Source-agnostic — the modal renders this without
 * caring whether it came from a `wmb://` URL or a saved note reference.
 */

export type SermonReferenceContent = {
    type: 'sermon';
    title: string;
    dateMs: number | null;
    location: string | null;
    paragraphIndex: number | null;
    paragraphText: string | null;
};

export type BibleReferenceContent = {
    type: 'bible';
    label: string;
    versionAbbreviation: string;
    verses: BibleBook[];
};

export type DocReferenceContent = {
    type: 'doc';
    title: string;
    contentSnippet: string | null;
};

export type BookReferenceContent = {
    type: 'book';
    bookTitle: string;
    chapterHeading: string;
    chapterTitle: string;
    lineIndex: number | null;
    lineText: string | null;
    textInstalled: boolean;
};

/** A reference to a document type added by a newer version of the app. */
export type UnsupportedReferenceContent = {
    type: 'unsupported';
    title: string;
};

export type ReferenceContent =
    | SermonReferenceContent
    | BibleReferenceContent
    | DocReferenceContent
    | BookReferenceContent
    | UnsupportedReferenceContent;
