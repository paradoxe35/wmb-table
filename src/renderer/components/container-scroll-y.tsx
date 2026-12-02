import React from 'react';

/** A scroll area that fills the rest of its column, whatever appears above it. */
const ContainerScrollY: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({
    children,
    className = '',
    ...props
}) => (
    <div {...props} className={`container-y container-y--fill ${className}`}>
        {children}
    </div>
);

export default ContainerScrollY;
