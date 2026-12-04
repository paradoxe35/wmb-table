import { app } from 'electron';

/** Chromium reads Linux system voices through speech-dispatcher only when this switch is set. */
export function enableLinuxSystemVoices(platform: NodeJS.Platform = process.platform): void {
    if (platform !== 'linux') return;
    app.commandLine.appendSwitch('enable-speech-dispatcher');
}
