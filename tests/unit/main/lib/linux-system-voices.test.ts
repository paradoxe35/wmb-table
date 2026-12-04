import { beforeEach, describe, expect, it, vi } from 'vitest';

const { appendSwitch } = vi.hoisted(() => ({ appendSwitch: vi.fn<(name: string) => void>() }));

vi.mock('electron', () => ({ app: { commandLine: { appendSwitch } } }));

import { enableLinuxSystemVoices } from '@main/lib/linux-system-voices';

describe('enableLinuxSystemVoices', () => {
    beforeEach(() => appendSwitch.mockReset());

    it('turns on speech-dispatcher on Linux', () => {
        enableLinuxSystemVoices('linux');
        expect(appendSwitch).toHaveBeenCalledExactlyOnceWith('enable-speech-dispatcher');
    });

    it.each(['win32', 'darwin'] as const)('leaves %s alone', (platform) => {
        enableLinuxSystemVoices(platform);
        expect(appendSwitch).not.toHaveBeenCalled();
    });
});
