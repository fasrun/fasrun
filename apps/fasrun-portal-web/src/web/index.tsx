// FASRUN-PORTAL-WEB browser entry assembling @fasrun/frontend-app shell and built-in specimen route (SF-7 T001, D-1).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createFrontendAppRegistry, FasrunPortalShell } from '@fasrun/frontend-app';
import { createFrontendPlugin, createNavItemExtension, createPageExtension } from '@fasrun/frontend-plugin-api';
import { Card, UiSpecimenPage, WorkStatusBadge } from '@fasrun/ui';

const corePortalPlugin = createFrontendPlugin({
  id: 'fasrun.core.portal',
  displayName: 'Fasrun 帆驭核心壳层',
  version: '0.1.0',
  isBuiltIn: true,
  extensions: [
    createNavItemExtension({
      id: 'core.nav.home',
      surface: 'workbench',
      group: 'main',
      label: '工作台',
      path: '/',
      order: 1,
      requiredPermissions: [],
    }),
    createNavItemExtension({
      id: 'core.nav.specimen',
      surface: 'workbench',
      group: 'main',
      label: '组件样张',
      path: '/specimen',
      order: 99,
      requiredPermissions: [],
    }),
    createPageExtension({
      id: 'core.workbench.home',
      surface: 'workbench',
      path: '/',
      title: '工作台首页',
      requiredPermissions: [],
      render: () => (
        <Card title="Fasrun 帆驭 · 个人工作台" subtitle="前端插件壳层与设计系统已就绪">
          <WorkStatusBadge status="executing" showPrimaryAction />
        </Card>
      ),
    }),
    createPageExtension({
      id: 'core.workbench.specimen',
      surface: 'workbench',
      path: '/specimen',
      title: '组件样张',
      requiredPermissions: [],
      render: (ctx) => <UiSpecimenPage initialTheme={ctx.theme} />,
    }),
  ],
});

const registry = createFrontendAppRegistry([corePortalPlugin]);

function App() {
  const initialPath = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const initialTheme = params.get('theme') === 'dark' ? 'dark' : 'light';

  return (
    <FasrunPortalShell
      registry={registry}
      initialPath={initialPath}
      initialTheme={initialTheme}
      orgId="org_default"
      memberId="usr_preview"
      memberDisplayName="预览成员"
      effectivePermissions={new Set(['work.view', 'work.create'])}
    />
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
