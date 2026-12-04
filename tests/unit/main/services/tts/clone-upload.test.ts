import { describe, expect, it } from 'vitest';
import { cloneFilePartHeader, cloneUploadFile } from '@main/services/tts/clone-upload';

describe('cloneUploadFile', () => {
    it.each([
        ['audio/wav', 'voice.wav', 'audio/wav'],
        ['audio/x-wav', 'voice.wav', 'audio/wav'],
        ['audio/mpeg', 'voice.mp3', 'audio/mpeg'],
        ['audio/mp4', 'voice.m4a', 'audio/mp4'],
        ['audio/x-m4a', 'voice.m4a', 'audio/mp4'],
    ])('names a %s sample %s', (type, fileName, mimeType) => {
        expect(cloneUploadFile(type)).toEqual({ fileName, mimeType });
    });

    it('keeps the old mp3 label for a sample of unknown type', () => {
        expect(cloneUploadFile(undefined)).toEqual({
            fileName: 'voice.mp3',
            mimeType: 'audio/mpeg',
        });
        expect(cloneUploadFile('text/plain')).toEqual({
            fileName: 'voice.mp3',
            mimeType: 'audio/mpeg',
        });
    });

    it('never puts a name or type from the renderer in the header', () => {
        const header = cloneFilePartHeader('b', 'files', 'audio/wav"\r\nX-Evil: 1');
        expect(header).toBe(
            '--b\r\nContent-Disposition: form-data; name="files"; filename="voice.mp3"\r\nContent-Type: audio/mpeg\r\n\r\n',
        );
        expect(cloneFilePartHeader('b', 'clip', 'audio/wav')).toContain(
            'filename="voice.wav"\r\nContent-Type: audio/wav',
        );
    });
});
