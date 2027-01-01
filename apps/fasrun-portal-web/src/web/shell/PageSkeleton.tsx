import { ConfigSkeleton, useFasrunLocale } from '@fasrun/ui';
import { messages } from '../messages.js';

function Heading({ subtitle = false }: { subtitle?: boolean }) {
  return (
    <div className="sk-heading">
      <div>
        <span className="sk-bar sk-title" />
        {subtitle && <span className="sk-bar sk-subtitle" />}
      </div>
      <span className="sk-bar sk-action" />
    </div>
  );
}
function Toolbar() {
  return (
    <div className="sk-toolbar">
      <span className="sk-bar" />
      <span className="sk-bar" />
    </div>
  );
}
function Metrics({ count }: { count: number }) {
  return (
    <div className="sk-metrics">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="sk-panel">
          <span className="sk-bar sk-label" />
          <span className="sk-bar sk-value" />
        </div>
      ))}
    </div>
  );
}
function Rows({ count = 7 }: { count?: number }) {
  return (
    <div className="sk-panel sk-rows">
      <Toolbar />
      {Array.from({ length: count }, (_, i) => (
        <div className="sk-row" key={i}>
          <span className="sk-bar" />
          <span className="sk-bar" />
          <span className="sk-bar" />
        </div>
      ))}
    </div>
  );
}
function Detail() {
  return (
    <div className="sk-panel sk-detail">
      <Heading subtitle />
      <Toolbar />
      <span className="sk-bar" />
      <span className="sk-bar sk-subtitle" />
      <span className="sk-bar sk-label" />
    </div>
  );
}
function Home({ board }: { board: boolean }) {
  return (
    <>
      <Heading subtitle />
      <div className="sk-overview">
        <Metrics count={5} />
        <Metrics count={2} />
      </div>
      <div className="sk-panel sk-inbox">
        <Toolbar />
        <div className="sk-lanes" data-board={board}>
          {[0, 1, 2].map((i) => (
            <div className="sk-lane" key={i}>
              <span className="sk-bar sk-label" />
              {(board || i === 0) && (
                <div className="sk-panel">
                  <span className="sk-bar sk-subtitle" />
                  <span className="sk-bar" />
                  <span className="sk-bar sk-action" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="sk-dashboard">
        <Rows count={3} />
        <Rows count={3} />
      </div>
    </>
  );
}
function Layout({ path, board }: { path: string; board: boolean }) {
  switch (path) {
    case '/':
      return <Home board={board} />;
    case '/todos':
      return (
        <div className="sk-split sk-todos">
          <Rows count={5} />
          <Detail />
        </div>
      );
    case '/works/new':
      return (
        <div className="sk-panel sk-form">
          <Heading />
          {[0, 1, 2, 3].map((i) => (
            <div className="sk-field" key={i}>
              <span className="sk-bar sk-label" />
              <span className="sk-bar" />
            </div>
          ))}
        </div>
      );
    case '/works/detail':
    case '/about':
      return <Detail />;
    case '/insights/analytics':
    case '/insights/costs':
      return (
        <>
          <Heading subtitle />
          <Toolbar />
          <Metrics count={4} />
          <div className="sk-charts">
            <Detail />
            <Detail />
          </div>
          <Rows count={3} />
        </>
      );
    case '/insights/activity':
    case '/notifications':
      return (
        <>
          <Heading subtitle />
          <div className="sk-feed">
            <Rows />
          </div>
        </>
      );
    case '/specs':
    case '/machines':
      return (
        <>
          <Heading subtitle />
          <Toolbar />
          <div className="sk-split sk-tree">
            <Rows count={6} />
            <Rows />
          </div>
        </>
      );
    case '/repos':
      return (
        <>
          <Heading subtitle />
          <Toolbar />
          <Metrics count={4} />
          <Rows />
        </>
      );
    default:
      return (
        <>
          <Heading subtitle />
          <Toolbar />
          <Rows />
        </>
      );
  }
}
export function PageSkeleton({ path, orgId, memberId }: { path: string; orgId?: string; memberId?: string }) {
  const msg = messages(useFasrunLocale());
  if (path.startsWith('/admin/')) return <ConfigSkeleton />;
  let board = false;
  if (path === '/' && memberId) {
    try {
      board = localStorage.getItem('fasrun.home.inbox:' + JSON.stringify([orgId, memberId]) + ':board') === '1';
    } catch {
      /* Same list default as HomeInbox when storage is unavailable. */
    }
  }
  return (
    <div className="fr-page-skeleton" data-home={path === '/'} role="status" data-testid="page-skeleton">
      <span className="fr-sr">{msg('正在加载页面')}</span>
      <div className="sk-layout" aria-hidden="true" aria-busy="true">
        <Layout path={path} board={board} />
      </div>
    </div>
  );
}
