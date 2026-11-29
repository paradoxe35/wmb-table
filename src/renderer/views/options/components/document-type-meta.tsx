import type { ReactNode } from 'react';
import { BookOutlined, FileTextOutlined, HistoryOutlined, ReadOutlined } from '@ant-design/icons';
import type { DocumentType } from '@shared/types';

export const DOCUMENT_TYPE_META: Record<
    DocumentType,
    { icon: ReactNode; color: string; label: string }
> = {
    sermon: { icon: <HistoryOutlined />, color: 'blue', label: 'Prédication' },
    bible: { icon: <BookOutlined />, color: 'green', label: 'Bible' },
    custom: { icon: <FileTextOutlined />, color: 'orange', label: 'Document' },
    book: { icon: <ReadOutlined />, color: 'purple', label: 'Livre' },
};
