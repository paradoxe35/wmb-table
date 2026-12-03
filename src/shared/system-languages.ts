const SYSTEM_LANGUAGES_SWITCH = '--wmb-system-languages=';

/** Main reads the computer's languages; the sandboxed window receives them as a switch. */
export function systemLanguagesArgument(languages: readonly string[]): string {
    return `${SYSTEM_LANGUAGES_SWITCH}${languages.join(',')}`;
}

export function readSystemLanguagesArgument(argv: readonly string[]): string[] {
    const argument = argv.find((arg) => arg.startsWith(SYSTEM_LANGUAGES_SWITCH));
    return argument?.slice(SYSTEM_LANGUAGES_SWITCH.length).split(',').filter(Boolean) ?? [];
}
