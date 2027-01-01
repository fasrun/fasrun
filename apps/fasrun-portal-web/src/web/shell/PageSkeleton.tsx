import { ConfigSkeleton, useFasrunLocale } from '@fasrun/ui';
import { messages } from '../messages.js';
/** Keep the shell interactive while the current route fetches its first snapshot. */
export function PageSkeleton({ path }: { path: string }) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  if (path.startsWith('/admin/')) return <ConfigSkeleton />;
  const home = path === '/';
  const form = ['/works/new', '/repos'].includes(path);
  const cards = home || path.startsWith('/insights/');
  return (
    <div className="fr-page-skeleton" data-home={home} role="status" data-testid="page-skeleton">
      <span className="fr-sr">{msg('正在加载页面')}</span>
      <div className="sk-layout" aria-hidden="true" aria-busy="true">
        <div className="sk-heading">
          <div>
            <span className="sk-bar sk-title" />
            {home && <span className="sk-bar sk-subtitle" />}
          </div>
          <span className="sk-bar sk-action" />
        </div>
        {cards && (
          <div className="sk-metrics">
            {[0, 1, 2, 3].map((id) => (
              <div key={id} className="sk-panel">
                <span className="sk-bar sk-label" />
                <span className="sk-bar sk-value" />
              </div>
            ))}
          </div>
        )}
        {home ? (
          <div className="sk-panel sk-inbox">
            <div className="sk-toolbar">
              <span className="sk-bar" />
              <span className="sk-bar" />
            </div>
            <div className="sk-lanes">
              {[0, 1, 2].map((id) => (
                <div className="sk-lane" key={id}>
                  <span className="sk-bar sk-label" />
                  <div className="sk-panel">
                    <span className="sk-bar sk-label" />
                    <span className="sk-bar" />
                    <span className="sk-bar sk-subtitle" />
                    <span className="sk-bar sk-value" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className={form ? 'sk-panel sk-form' : 'sk-rows'}>
            {[0, 1, 2, 3].map((id) => (
              <div className={form ? 'sk-field' : 'sk-panel'} key={id}>
                <span className="sk-bar sk-label" />
                <span className="sk-bar" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
