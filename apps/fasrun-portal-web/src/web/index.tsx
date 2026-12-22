// FASRUN-PORTAL-WEB browser entry assembling all 5 frontend plugins (B1-B5, B7, B16-B18, B20, C1-C3) on Xinghe Tech dataset (SF-7 T008 & T009, D-1, D-8).
import type { PortalAuthSession } from '../auth.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { XINGHE_ORG_MAIN_ID } from '@fasrun/plugin-entry-web';
import type { WorkDetailTabKey } from '@fasrun/plugin-orchestration-web';
import { PortalWorkbenchApp, type PortalRolePreset } from './PortalWorkbenchApp.js';

const VALID_ROLES = new Set<PortalRolePreset>([
  'team_lead',
  'org_admin',
  'operator',
  'security_admin',
  'budget_admin',
  'platform_auditor',
  'env_template_admin',
  'platform_admin',
  'member',
  'viewer',
]);
const VALID_TABS = new Set<WorkDetailTabKey>(['spec', 'plan', 'executions', 'review']);

async function logout() {
  const response = await fetch('/auth/logout', { method: 'POST' });
  if (!response.ok) throw new Error('Logout failed');
  const { logoutUrl } = (await response.json()) as { logoutUrl: string };
  window.location.assign(logoutUrl);
}
function BrowserApp({ session }: { session?: PortalAuthSession }) {
  const initialPath = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const initialTheme = params.get('theme') === 'dark' ? 'dark' : 'light';
  const initialOrgId = params.get('org') || XINGHE_ORG_MAIN_ID;
  const initialTeamId = params.get('team') || null;
  const roleParam = params.get('role') as PortalRolePreset | null;
  const rolePreset: PortalRolePreset = roleParam && VALID_ROLES.has(roleParam) ? roleParam : 'team_lead';
  const mobileParam = params.get('mobile');
  const mobileViewport = mobileParam === '1' ? true : mobileParam === '0' ? false : undefined;
  const initialCommandPaletteOpen = params.get('cmdk') === '1';
  const initialAssistantOpen = params.get('assistant') === '1';
  const initialSearchQuery = params.get('q') ?? '';
  const initialWorkId = params.get('work') || null;
  const tabParam = params.get('tab') as WorkDetailTabKey | null;
  const initialWorkTab: WorkDetailTabKey = tabParam && VALID_TABS.has(tabParam) ? tabParam : 'spec';
  const initialExecutionId = params.get('exec') || null;
  const initialTraceFilter = params.get('workKey') ?? '';
  const initialTraceId = params.get('trace') || null;

  return (
    <PortalWorkbenchApp
      {...(session ? { authSession: session, onLogoutConfirmed: logout } : {})}
      previewSlot={!session && params.get('slot') === 'pure'}
      initialPath={initialPath}
      initialTheme={initialTheme}
      initialOrgId={initialOrgId}
      initialTeamId={initialTeamId}
      rolePreset={rolePreset}
      {...(mobileViewport !== undefined ? { mobileViewport } : {})}
      initialCommandPaletteOpen={initialCommandPaletteOpen}
      initialAssistantOpen={initialAssistantOpen}
      initialSearchQuery={initialSearchQuery}
      initialWorkId={initialWorkId}
      initialWorkTab={initialWorkTab}
      initialExecutionId={initialExecutionId}
      initialTraceFilter={initialTraceFilter}
      initialTraceId={initialTraceId}
      syncBrowserUrl
    />
  );
}

async function mount(root: HTMLElement) {
  let session: PortalAuthSession | undefined;
  if (document.querySelector('meta[name="fasrun-auth"][content="oidc"]')) {
    try {
      const response = await fetch('/auth/session', { cache: 'no-store' });
      if (response.status === 401) {
        window.location.replace('/auth/login');
        return;
      }
      if (!response.ok) throw new Error();
      session = (await response.json()) as PortalAuthSession;
      if (session.authMode !== 'oidc') throw new Error();
    } catch {
      root.textContent = '无法读取登录信息，请刷新页面重试。';
      return;
    }
  }
  createRoot(root).render(
    <StrictMode>
      <BrowserApp {...(session ? { session } : {})} />
    </StrictMode>,
  );
}
const root = document.getElementById('root');
if (root) void mount(root);
