import { message } from 'antd';
import i18n from '@renderer/i18n';

const UNSUPPORTED_DOCUMENT_MESSAGE_KEY = 'unsupported-document';

export function getUnsupportedDocumentMessage(): string {
    return i18n.t('Ce document nécessite une version plus récente de Wmb Table.');
}

/** Shown instead of opening a document whose type comes from a newer version of the app. */
export function notifyUnsupportedDocument(): void {
    void message.warning({
        key: UNSUPPORTED_DOCUMENT_MESSAGE_KEY,
        content: getUnsupportedDocumentMessage(),
    });
}
