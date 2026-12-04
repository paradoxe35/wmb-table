import type { ReactNode } from 'react';
import { Badge } from 'antd';

/** The dot that marks something waiting for the user; an update is news, not an error. */
export default function AttentionBadge({
    show,
    title,
    offset,
    className,
    children,
}: {
    show: boolean;
    title?: string;
    offset?: [number, number];
    /** antd Menu passes its icon class here when the badge is a menu item's icon. */
    className?: string;
    children: ReactNode;
}) {
    return (
        <Badge
            dot={show}
            color="var(--ant-color-primary)"
            title={show ? title : undefined}
            offset={offset}
            className={className}
        >
            {children}
        </Badge>
    );
}
