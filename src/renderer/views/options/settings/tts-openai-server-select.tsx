import { useEffect, useRef, useState } from 'react';
import { AutoComplete, Select } from 'antd';
import { useTranslation } from 'react-i18next';
import { useDebouncedCommit } from '@renderer/hooks/use-debounced-commit';

/** The model and voice fields of an OpenAI-compatible server. */

const FREE_TEXT_DELAY_MS = 500;

type AutoCompleteOptions = NonNullable<React.ComponentProps<typeof AutoComplete>['options']>;
type SelectOptions = NonNullable<React.ComponentProps<typeof Select>['options']>;

interface ChoiceProps {
    id: string;
    value: string;
    placeholder: string;
    options: AutoCompleteOptions;
    onChange: (value: string) => void;
}

/** A list to pick from that also takes any typed value, for servers that list nothing. */
function FreeTextSelect({ id, value, placeholder, options, onChange }: ChoiceProps) {
    const [localValue, setLocalValue] = useState(value);
    const commit = useDebouncedCommit((next: string) => onChange(next.trim()), FREE_TEXT_DELAY_MS);
    const focusedRef = useRef(false);
    const [typing, setTyping] = useState(false);

    useEffect(() => {
        if (focusedRef.current || commit.isPending()) return;
        setLocalValue(value);
    }, [value, commit]);

    function matches(input: string, option?: AutoCompleteOptions[number]): boolean {
        if (!typing) return true;
        const query = input.toLowerCase();
        const searchText = (option as { searchText?: string } | undefined)?.searchText;
        return [option?.value, searchText ?? option?.label].some((text) =>
            String(text ?? '')
                .toLowerCase()
                .includes(query),
        );
    }

    return (
        <AutoComplete
            id={id}
            style={{ width: '100%' }}
            value={localValue}
            placeholder={placeholder}
            options={options}
            showSearch={{ filterOption: matches }}
            onChange={(next: string) => {
                setTyping(true);
                setLocalValue(next);
                commit.schedule(next);
            }}
            onSelect={(next: string) => {
                setTyping(false);
                setLocalValue(next);
                commit.cancel();
                onChange(next);
            }}
            onFocus={() => {
                focusedRef.current = true;
                setTyping(false);
            }}
            onBlur={() => {
                focusedRef.current = false;
                commit.flush();
            }}
        />
    );
}

function optionValues(options: AutoCompleteOptions): string[] {
    return options.flatMap((option) =>
        'options' in option && Array.isArray(option.options)
            ? optionValues(option.options as AutoCompleteOptions)
            : [String(option.value ?? '')],
    );
}

/**
 * The server's list, like the other providers' selects, that still takes a typed id the server
 * does not list, such as a Kokoro blend `af_bella+af_sky`.
 */
function ListedSelect({ id, value, placeholder, options, onChange }: ChoiceProps) {
    const { t } = useTranslation();
    const [search, setSearch] = useState('');
    const known = new Set(optionValues(options));
    const typed = search.trim();
    const extra = [
        ...(value && !known.has(value) ? [{ label: value, searchText: value, value }] : []),
        ...(typed && !known.has(typed) && typed !== value
            ? [
                  {
                      label: t('Utiliser « {{id}} »', {
                          id: typed,
                          interpolation: { escapeValue: false },
                      }),
                      searchText: typed,
                      value: typed,
                  },
              ]
            : []),
    ];

    return (
        <Select
            id={id}
            style={{ width: '100%' }}
            value={value || undefined}
            placeholder={placeholder}
            showSearch={{
                optionFilterProp: 'searchText',
                searchValue: search,
                onSearch: setSearch,
            }}
            options={[...extra, ...options] as SelectOptions}
            onChange={(next: string) => {
                setSearch('');
                onChange(next);
            }}
        />
    );
}

/** A plain list when the server lists something, as on the other providers; else free text. */
export default function ServerChoice(props: ChoiceProps) {
    return props.options.length === 0 ? <FreeTextSelect {...props} /> : <ListedSelect {...props} />;
}
