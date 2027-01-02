import { PageHeader } from './Primitives.js';
import type { ReactNode } from 'react';

interface ListPageHeaderProps {
  caption: ReactNode;
  tabs: ReactNode;
  actions?: ReactNode;
  create?: ReactNode;
  total: ReactNode;
  children?: ReactNode;
  className?: string;
}

/** Keep the heading available to assistive technology when the shell already names the page. */
export function ListPageHeader({
  caption,
  tabs,
  actions,
  create,
  total,
  children,
  className = 'page-header',
}: ListPageHeaderProps) {
  return (
    <PageHeader layout="list" title={caption} tabs={tabs} actions={actions} className={className}>
      <div className="fr-list-bottom">
        <div className="fr-list-create page-header-right" data-fasrun-page-actions="">
          {create}
        </div>
        <span className="fr-list-total">{total}</span>
        {children && <div className="fr-list-options toolbar-right">{children}</div>}
      </div>
    </PageHeader>
  );
}
