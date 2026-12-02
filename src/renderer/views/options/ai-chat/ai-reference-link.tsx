import { Children, isValidElement, type ReactNode } from 'react';
import type React from 'react';
import { Tag, Tooltip } from 'antd';
import { useTranslation } from 'react-i18next';
import { toSafeExternalUrl } from '@shared/external-url';
import { parseWmbLink, useWmbLinkNavigate } from '@renderer/hooks/use-wmb-link';
import { useResolvedBookLink } from './use-resolved-book-link';

const REF_COLORS = {
    sermon: 'blue',
    bible: 'green',
    doc: 'orange',
    book: 'purple',
};

function ExternalLink({ href, children }: { href?: string; children: React.ReactNode }) {
    const externalUrl = toSafeExternalUrl(href);
    if (!externalUrl) return <span>{children}</span>;

    return (
        <a href={externalUrl} target="_blank" rel="noopener noreferrer">
            {children}
        </a>
    );
}

function textOf(node: ReactNode): string {
    return Children.toArray(node)
        .map((child) => {
            if (typeof child === 'string' || typeof child === 'number') return String(child);
            if (isValidElement<{ children?: ReactNode }>(child))
                return textOf(child.props.children);
            return '';
        })
        .join('');
}

/** A book link the catalogue cannot place: shown, but never opened onto an error tab. */
function UnresolvedReference({ href, children }: { href: string; children: React.ReactNode }) {
    const { t } = useTranslation();
    return (
        <Tooltip title={t('Référence introuvable')} trigger={['hover', 'focus']}>
            <Tag
                className="ai-reference-tag ai-reference-tag--unresolved"
                data-href={href}
                tabIndex={0}
                aria-disabled="true"
                style={{ cursor: 'not-allowed', fontSize: 'var(--fs-rel-xl)', opacity: 0.7 }}
                bordered={false}
            >
                {children}
            </Tag>
        </Tooltip>
    );
}

export default function AiReferenceLink(
    props: React.AnchorHTMLAttributes<HTMLAnchorElement> & { node?: unknown },
) {
    const { href, children } = props;
    const navigate = useWmbLinkNavigate();

    const ref = href ? parseWmbLink(href) : null;
    const book = useResolvedBookLink(ref?.type === 'book' ? href : undefined, textOf(children));
    if (!href || !ref) return <ExternalLink href={href}>{children}</ExternalLink>;
    if (book?.status === 'unresolved') {
        return <UnresolvedReference href={href}>{children}</UnresolvedReference>;
    }

    const target = book?.status === 'resolved' ? book.href : href;
    const label = book?.status === 'resolved' ? book.label : children;

    const handleClick = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        navigate(target);
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        e.stopPropagation();
        navigate(target);
    };

    return (
        <Tag
            className="ai-reference-tag"
            data-href={target}
            role="link"
            tabIndex={0}
            color={REF_COLORS[ref.type]}
            onClick={handleClick}
            onKeyDown={handleKeyDown}
            style={{ cursor: 'pointer', fontSize: 'var(--fs-rel-xl)' }}
            bordered={false}
        >
            {label}
        </Tag>
    );
}
