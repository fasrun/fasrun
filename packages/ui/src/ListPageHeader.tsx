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
    <header className={'fr-list-head ' + className}>
      <div className="fr-list-caption">{caption}</div>
      <div className="fr-list-top">
        {tabs}
        <div className="fr-list-tools page-header-right">{actions}</div>
      </div>
      <div className="fr-list-bottom">
        <div className="fr-list-create page-header-right" data-fasrun-page-actions="">
          {create}
        </div>
        <span className="fr-list-total">{total}</span>
        {children && <div className="fr-list-options toolbar-right">{children}</div>}
      </div>
    </header>
  );
}
