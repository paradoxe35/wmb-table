import { describe, expect, it } from 'vitest';
import { defaultEdgeVoice, effectiveEdgeVoice } from '@shared/edge-voice';
import type { TtsVoice } from '@shared/tts.types';

const voice = (id: string, gender: TtsVoice['gender']): TtsVoice => ({
    id,
    name: id,
    languageCodes: [id.split('-')[0]],
    gender,
});

/** Edge's list order, as it was fetched on 2026-12-02. */
const LISTED = [
    voice('en-AU-WilliamMultilingualNeural', 'male'),
    voice('en-AU-NatashaNeural', 'female'),
    voice('fr-BE-CharlineNeural', 'female'),
    voice('fr-BE-GerardNeural', 'male'),
    voice('fr-CA-ThierryNeural', 'male'),
    voice('fr-CA-SylvieNeural', 'female'),
    voice('fr-FR-YvetteNeural', 'female'),
    voice('fr-FR-YvesNeural', 'male'),
    voice('fr-CH-ArianeNeural', 'female'),
    voice('es-AR-ElenaNeural', 'female'),
    voice('es-AR-TomasNeural', 'male'),
];

describe('effectiveEdgeVoice', () => {
    it('keeps a listed voice, even one some Edge servers refuse', () => {
        expect(effectiveEdgeVoice(LISTED, 'fr-CA-SylvieNeural', 'fr')).toBe('fr-CA-SylvieNeural');
        expect(effectiveEdgeVoice(LISTED, 'fr-FR-YvesNeural', 'fr')).toBe('fr-FR-YvesNeural');
    });

    it('replaces a dropped female voice with a female one', () => {
        for (const dropped of [
            'fr-FR-DeniseNeural',
            'fr-FR-EloiseNeural',
            'fr-FR-VivienneMultilingualNeural',
        ]) {
            expect(effectiveEdgeVoice(LISTED, dropped, 'fr')).toBe('fr-BE-CharlineNeural');
        }
    });

    it('replaces a dropped male voice with a male one', () => {
        for (const dropped of ['fr-FR-HenriNeural', 'fr-FR-RemyMultilingualNeural']) {
            expect(effectiveEdgeVoice(LISTED, dropped, 'fr')).toBe('fr-BE-GerardNeural');
        }
    });

    it('prefers a reliable voice of the same country', () => {
        const withFrance = [...LISTED, voice('fr-FR-ClaireNeural', 'female')];
        expect(effectiveEdgeVoice(withFrance, 'fr-FR-DeniseNeural', 'fr')).toBe(
            'fr-FR-ClaireNeural',
        );
    });

    it('falls back to the voice of the language when the gender is unknown or has no voice', () => {
        expect(effectiveEdgeVoice(LISTED, 'fr-FR-UnknownNeural', 'fr')).toBe('fr-BE-GerardNeural');
        const onlyMale = LISTED.filter((v) => v.gender === 'male');
        expect(effectiveEdgeVoice(onlyMale, 'fr-FR-DeniseNeural', 'fr')).toBe('fr-BE-GerardNeural');
    });

    it('uses the voice of the reading language when none is chosen', () => {
        expect(effectiveEdgeVoice(LISTED, undefined, 'fr')).toBe('fr-BE-GerardNeural');
        expect(effectiveEdgeVoice(LISTED, '', 'en')).toBe('en-AU-WilliamMultilingualNeural');
        expect(effectiveEdgeVoice(LISTED, undefined, 'es')).toBe('es-AR-TomasNeural');
        expect(effectiveEdgeVoice(LISTED, undefined, 'zz')).toBeUndefined();
    });
});

describe('defaultEdgeVoice', () => {
    it('is the first male voice of the language, else its first voice', () => {
        expect(defaultEdgeVoice(LISTED, 'fr')).toBe('fr-BE-GerardNeural');
        expect(defaultEdgeVoice(LISTED, 'en')).toBe('en-AU-WilliamMultilingualNeural');
        expect(
            defaultEdgeVoice(
                LISTED.filter((v) => v.gender === 'female'),
                'fr',
            ),
        ).toBe('fr-BE-CharlineNeural');
    });

    it('picks a voice some Edge servers refuse only when the language has no other', () => {
        const franceOnly = LISTED.filter(
            (v) => !v.id.startsWith('fr-') || v.id.startsWith('fr-FR'),
        );
        expect(defaultEdgeVoice(franceOnly, 'fr')).toBe('fr-FR-YvesNeural');
        expect(effectiveEdgeVoice(franceOnly, 'fr-FR-DeniseNeural', 'fr')).toBe('fr-FR-YvesNeural');
    });
});
