import { useCallback, useRef, useState } from 'react';
import { Input, AutoComplete, Select, Typography } from 'antd';
import { SelectProps } from 'antd/es/select';
import { useTranslation } from 'react-i18next';
import { debounce } from '@renderer/utils/functions';
import { searchList } from '@renderer/utils/searchable';
import { useSearchStore } from '@renderer/stores';
import type { SearchCorpus } from '@renderer/stores/search.store';
import { SEARCH_CORPUS_LABELS } from './search-corpus';
import type { Suggestions, SearchMode } from '@shared/types';

const { Text } = Typography;

/** Suggestion counts are sermon documents, so they mean nothing in another corpus. */
function buildSuggestionOptions(query: string, suggestions: Suggestions[], showCount: boolean) {
    return searchList(suggestions, query, (sgg) => sgg.searchText).map((sgg) => ({
        value: sgg.searchText,
        label: (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>
                    <Text type="secondary">{sgg.searchText}</Text>
                </span>
                {showCount && <span>{sgg.found}</span>}
            </div>
        ),
    }));
}

export default function SearchInput({
    onSearch,
    loading,
    suggestions,
}: {
    onSearch: (value: string) => void;
    loading: boolean;
    suggestions: React.RefObject<Suggestions[]>;
}) {
    const { t } = useTranslation();
    const [options, setOptions] = useState<SelectProps<object>['options']>([]);
    const searchValue = useRef<string | null>(null);
    const searchMode = useSearchStore((s) => s.searchMode);
    const setSearchMode = useSearchStore((s) => s.setSearchMode);
    const searchCorpus = useSearchStore((s) => s.searchCorpus);
    const setSearchCorpus = useSearchStore((s) => s.setSearchCorpus);

    const searchModeOptions: { value: SearchMode; label: string }[] = [
        { value: 'any', label: t('Au moins un mot') },
        { value: 'all', label: t('Tous les mots') },
        { value: 'exact', label: t('Phrase exacte') },
    ];

    const searchCorpusOptions = (Object.keys(SEARCH_CORPUS_LABELS) as SearchCorpus[]).map(
        (corpus) => ({ value: corpus, label: t(SEARCH_CORPUS_LABELS[corpus]) }),
    );

    const handleSearchAutoComplete = (value: string) => {
        setOptions(
            value
                ? buildSuggestionOptions(value, suggestions.current, searchCorpus === 'sermons')
                : [],
        );
    };

    const onSelect = useCallback((value: string) => {
        searchValue.current = value;
    }, []);

    const handleSearch = useCallback(
        (value: string) => {
            if (searchValue.current || value) {
                onSearch(searchValue.current || value);
                searchValue.current = null;
            }
        },
        [onSearch],
    );

    return (
        <div className="search-input-container">
            <AutoComplete
                popupMatchSelectWidth={252}
                style={{ flex: '1 1 240px' }}
                options={options}
                onSelect={onSelect}
                onSearch={handleSearchAutoComplete}
            >
                <Input.Search
                    size="large"
                    minLength={3}
                    allowClear
                    loading={loading}
                    placeholder={t('Faites vos recherches ici')}
                    enterButton
                    onSearch={debounce(handleSearch, 100)}
                />
            </AutoComplete>
            <div className="search-select-row">
                <Select
                    size="large"
                    value={searchCorpus}
                    onChange={setSearchCorpus}
                    options={searchCorpusOptions}
                    className="search-corpus-select"
                    aria-label={t('Chercher dans')}
                    data-testid="search-corpus-select"
                />
                <Select
                    size="large"
                    value={searchMode}
                    onChange={setSearchMode}
                    options={searchModeOptions}
                    className="search-mode-select"
                    aria-label={t('Mode de recherche')}
                />
            </div>
        </div>
    );
}
