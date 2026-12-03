import type { ReactNode } from 'react';
import {
    BookOutlined,
    FileTextOutlined,
    FileUnknownOutlined,
    HistoryOutlined,
    ReadOutlined,
} from '@ant-design/icons';
import type { DocumentType } from '@shared/types';
import { isKnownDocumentType } from '@shared/document-type';

interface DocumentTypeMeta {
    icon: ReactNode;
    color: string;
    label: string;
}

export const DOCUMENT_TYPE_META: Record<DocumentType, DocumentTypeMeta> = {
    sermon: { icon: <HistoryOutlined />, color: 'blue', label: 'Prédication' },
    bible: { icon: <BookOutlined />, color: 'green', label: 'Bible' },
    custom: { icon: <FileTextOutlined />, color: 'orange', label: 'Document' },
    book: { icon: <ReadOutlined />, color: 'purple', label: 'Livre' },
};

const UNKNOWN_DOCUMENT_TYPE_META: DocumentTypeMeta = {
    icon: <FileUnknownOutlined />,
    color: 'default',
    label: 'Document',
};

/** Items synced from a newer app version can carry a type this version does not know. */
export function getDocumentTypeMeta(documentType: unknown): DocumentTypeMeta {
    return isKnownDocumentType(documentType)
        ? DOCUMENT_TYPE_META[documentType]
        : UNKNOWN_DOCUMENT_TYPE_META;
}
