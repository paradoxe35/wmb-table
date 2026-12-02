import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input, Modal } from 'antd';
import { formatBookPages } from '@shared/book-citation';
import { parseBookPageInput } from './book-pages';
import type { BookPages } from './use-book-pages';

function PageNumberForm({ pages, onGo }: { pages: BookPages; onGo: (page: number) => void }) {
    const { t } = useTranslation();
    const [text, setText] = useState('');
    const [error, setError] = useState<string | null>(null);
    const { first, last } = pages.range;

    const submit = (event: FormEvent) => {
        event.preventDefault();
        const input = parseBookPageInput(text, pages.range);
        if (!('error' in input)) {
            onGo(input.page);
            return;
        }
        setError(
            input.error === 'out-of-range'
                ? t(
                      'La page {{page}} n’est pas dans ce livre. Choisissez une page de {{first}} à {{last}}.',
                      {
                          page: input.page,
                          first,
                          last,
                      },
                  )
                : t('Saisissez un numéro de page de {{first}} à {{last}}.', { first, last }),
        );
    };

    return (
        <form className="book-page-picker__form" onSubmit={submit} noValidate>
            <Input
                autoFocus
                inputMode="numeric"
                value={text}
                onChange={(event) => {
                    setText(event.target.value);
                    setError(null);
                }}
                placeholder={`${first}–${last}`}
                status={error ? 'error' : undefined}
                aria-label={t('Numéro de page')}
                aria-invalid={!!error}
                aria-describedby="book-page-picker-help"
            />
            <Button type="primary" htmlType="submit">
                {t('Aller')}
            </Button>
            <div
                id="book-page-picker-help"
                className={`book-page-picker__help${error ? ' book-page-picker__help--error' : ''}`}
                role={error ? 'alert' : undefined}
            >
                {error ?? t('Toute page du livre, de {{first}} à {{last}}', { first, last })}
            </div>
        </form>
    );
}

function ChapterPageGrid({ pages, onGo }: { pages: BookPages; onGo: (page: number) => void }) {
    const { t } = useTranslation();

    if (pages.stops.length === 0) {
        return (
            <div className="book-page-picker__empty">
                {t('Ce chapitre n’a pas de pages imprimées')}
            </div>
        );
    }
    return (
        <div className="book-page-picker__grid document-number-grid">
            {pages.stops.map((stop) => {
                const current = stop.page === pages.currentPage;
                return (
                    <Button
                        key={stop.page}
                        size="small"
                        type={current ? 'primary' : 'dashed'}
                        aria-current={current ? 'page' : undefined}
                        aria-label={formatBookPages(pages.languageCode, stop.page)}
                        onClick={() => onGo(Number(stop.page))}
                    >
                        {stop.page}
                    </Button>
                );
            })}
        </div>
    );
}

export function BookPagePicker({
    open,
    pages,
    onClose,
}: {
    open: boolean;
    pages: BookPages;
    onClose: () => void;
}) {
    const { t } = useTranslation();
    const { stops, languageCode } = pages;

    const go = (page: number) => {
        onClose();
        requestAnimationFrame(() => pages.goToPage(page));
    };

    return (
        <Modal
            title={t('Aller à la page')}
            open={open}
            footer={null}
            onCancel={onClose}
            width={480}
            destroyOnHidden
        >
            <div className="book-page-picker">
                <PageNumberForm pages={pages} onGo={go} />
                <div className="book-page-picker__label">
                    {t('Pages de ce chapitre')}
                    {stops.length > 0 && (
                        <span className="book-page-picker__span">
                            {formatBookPages(languageCode, stops[0].page, stops.at(-1)?.page)}
                        </span>
                    )}
                </div>
                <ChapterPageGrid pages={pages} onGo={go} />
            </div>
        </Modal>
    );
}
