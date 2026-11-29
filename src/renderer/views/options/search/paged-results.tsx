import type { ReactNode } from 'react';
import { Pagination, Typography } from 'antd';
import { useTranslation } from 'react-i18next';

export default function PagedResults({
    foundLabel,
    page,
    pageSize,
    total,
    onPageChange,
    children,
}: {
    foundLabel: string;
    page: number;
    pageSize: number;
    total: number;
    onPageChange: (page: number) => void;
    children: ReactNode;
}) {
    const { t } = useTranslation();
    const totalPages = Math.ceil(total / pageSize);
    const summary =
        total === 0
            ? t('Aucun résultat trouvé')
            : totalPages > 1
              ? `${foundLabel}, ${t('page ({{current}}/{{total}})', { current: page, total: totalPages })}`
              : foundLabel;

    return (
        <>
            <div className="mt-2 flex flex-center">
                <Typography.Text type="secondary">{summary}</Typography.Text>
            </div>
            {children}
            {totalPages > 1 && (
                <div className="mt-2 flex flex-center" style={{ paddingBottom: 20 }}>
                    <Pagination
                        current={page}
                        onChange={onPageChange}
                        showSizeChanger={false}
                        pageSize={pageSize}
                        total={total}
                    />
                </div>
            )}
        </>
    );
}
