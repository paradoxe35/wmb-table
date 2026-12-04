export interface CloneUploadFile {
    fileName: string;
    mimeType: string;
}

const WAV = { fileName: 'voice.wav', mimeType: 'audio/wav' };
const MP3 = { fileName: 'voice.mp3', mimeType: 'audio/mpeg' };
const M4A = { fileName: 'voice.m4a', mimeType: 'audio/mp4' };

const BY_TYPE: Record<string, CloneUploadFile> = {
    'audio/wav': WAV,
    'audio/x-wav': WAV,
    'audio/wave': WAV,
    'audio/vnd.wave': WAV,
    'audio/mpeg': MP3,
    'audio/mp3': MP3,
    'audio/mp4': M4A,
    'audio/x-m4a': M4A,
    'audio/m4a': M4A,
};

/**
 * The name and type a voice sample goes up with, from the type the reader's file had. Fixed
 * names only: the renderer's file name never reaches a multipart header.
 */
export function cloneUploadFile(mimeType: string | undefined): CloneUploadFile {
    const type = (mimeType ?? '').split(';')[0].trim().toLowerCase();
    return BY_TYPE[type] ?? MP3;
}

export function cloneFilePartHeader(boundary: string, field: string, mimeType?: string): string {
    const file = cloneUploadFile(mimeType);
    return `--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${file.fileName}"\r\nContent-Type: ${file.mimeType}\r\n\r\n`;
}
