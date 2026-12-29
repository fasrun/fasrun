import { applyLanguage, readPortalLocale } from './shell/language.js';
import { redirectToLogin, scheduleLogin } from './api/login.js';
import type { PortalAuthSession } from '../auth.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { WorkDetailTabKey } from '@fasrun/plugin-orchestration-web';
import type { PortalWorkbenchApp as Workbench, PortalRolePreset } from './PortalWorkbenchApp.js';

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
const VALID_TABS = new Set<WorkDetailTabKey>(['spec', 'plan', 'executions', 'review', 'activity']);

async function logout() {
  const response = await fetch('/auth/logout', { method: 'POST' });
  if (!response.ok) throw new Error('Logout failed');
  const { logoutUrl } = (await response.json()) as { logoutUrl: string };
  window.location.assign(logoutUrl);
}
function BrowserApp({
  session,
  PortalWorkbenchApp,
}: {
  session?: PortalAuthSession;
  PortalWorkbenchApp: typeof Workbench;
}) {
  const initialPath = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const initialTheme = params.get('theme') === 'dark' ? 'dark' : 'light';
  const initialOrgId = params.get('org');
  const initialTeamId = params.get('team') || null;
  const roleParam = params.get('role') as PortalRolePreset | null;
  const rolePreset: PortalRolePreset =
    roleParam && VALID_ROLES.has(roleParam)
      ? roleParam
      : !session && initialPath.startsWith('/admin/platform/')
        ? 'platform_admin'
        : !session && initialPath.startsWith('/admin/') && !initialPath.startsWith('/admin/team/')
          ? 'org_admin'
          : 'team_lead';
  const mobileParam = params.get('mobile');
  const mobileViewport = mobileParam === '1' ? true : mobileParam === '0' ? false : undefined;
  const initialCommandPaletteOpen = params.get('cmdk') === '1';
  const initialAssistantOpen = params.get('assistant') === '1';
  const initialSearchQuery = params.get('q') ?? '';
  const initialWorkId = params.get('work') || null;
  const tabParam = params.get('tab') as WorkDetailTabKey | null;
  const initialWorkTab: WorkDetailTabKey = tabParam && VALID_TABS.has(tabParam) ? tabParam : 'spec';
  const initialExecutionId = params.get('exec') || null;
  const initialTraceFilter =
    (window.location.pathname.endsWith('/traces') ? params.get('work') : null) ?? params.get('workKey') ?? '';
  const initialTraceId = params.get('trace') || null;

  return (
    <PortalWorkbenchApp
      {...(session ? { authSession: session, onLogoutConfirmed: logout } : {})}
      previewSlot={!session && params.get('slot') === 'pure'}
      initialPath={initialPath}
      initialTheme={initialTheme}
      {...(initialOrgId ? { initialOrgId } : {})}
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
  if (location.pathname === '/invite/accept') {
    const token = new URLSearchParams(location.search).get('token') ?? '';
    const { InviteAcceptPage } = await import('@fasrun/plugin-identity-web');
    const { FasrunThemeProvider } = await import('@fasrun/ui');
    createRoot(root).render(
      <FasrunThemeProvider theme={window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'}>
        <InviteAcceptPage token={token} />
      </FasrunThemeProvider>,
    );
    return;
  }
  const progress = root.querySelector('progress');
  const locale = readPortalLocale();
  const brand = applyLanguage(locale);
  const labelFor = (cn: string, en: string, tw: string) => (locale === 'en' ? en : locale === 'zh-TW' ? tw : cn);
  const name = root.querySelector('.boot strong');
  if (name) name.textContent = brand;
  progress?.setAttribute('aria-label', labelFor('准备进度', 'Loading progress', '準備進度'));
  const label = root.querySelector('.boot span');
  const stage = (step: number, text: string) => {
    if (progress && label) {
      progress.value = step;
      label.textContent = text;
    }
  };
  const authenticated = document.querySelector('meta[name="fasrun-auth"][content="oidc"]');
  stage(
    2,
    authenticated
      ? labelFor('正在确认登录信息', 'Checking sign-in', '正在確認登入資訊')
      : labelFor('正在加载工作空间', 'Loading workspace', '正在載入工作空間'),
  );
  try {
    // Fetch the application and session together without showing tenant data before authentication.
    const app = import('./PortalWorkbenchApp.js');
    const auth = authenticated ? fetch('/auth/session', { cache: 'no-store' }) : undefined;
    const [module, response] = await Promise.all([app, auth]);
    let session: PortalAuthSession | undefined;
    if (response) {
      if (response.status === 401) {
        await response.text();
        redirectToLogin();
        return;
      }
      if (!response.ok) throw new Error();
      session = (await response.json()) as PortalAuthSession;
      if (session.authMode !== 'oidc') throw new Error();
      const { bindPortalScope } = await import('./api/portal-api.js');
      const { configWindow } = await import('./config-window.js');
      const params = new URLSearchParams(window.location.search);
      const center = configWindow(
        session,
        window.location.pathname,
        params.get('org') ?? undefined,
        params.get('team'),
      );
      if (center.valid && center.session) {
        bindPortalScope(center.session, center.surface);
        if (center.surface !== 'workbench') {
          if (center.team) params.set('team', center.team.teamId);
          else params.delete('team');
          if (center.surface === 'platform-admin') params.delete('org');
          else params.set('org', center.orgId);
          window.history.replaceState(null, '', center.route + (params.size ? '?' + params.toString() : ''));
        }
      }
      scheduleLogin(Number(response.headers.get('x-fasrun-session-ttl-ms')));
    }
    stage(3, labelFor('正在准备工作台', 'Preparing workspace', '正在準備工作台'));
    await document.fonts.ready;
    stage(4, labelFor('准备就绪', 'Ready', '準備就緒'));
    createRoot(root).render(
      <StrictMode>
        <BrowserApp PortalWorkbenchApp={module.PortalWorkbenchApp} {...(session ? { session } : {})} />
      </StrictMode>,
    );
  } catch {
    window.dispatchEvent(new Event('fasrun:check-service'));
    if (label && progress) {
      progress.remove();
      label.textContent = labelFor(
        '工作空间加载失败，请刷新页面重试。',
        'Could not load the workspace. Please reload.',
        '工作空間載入失敗，請重新整理頁面。',
      );
      const retry = document.createElement('a');
      retry.href = window.location.href;
      retry.textContent = labelFor('重新加载', 'Reload', '重新載入');
      label.after(retry);
    } else
      root.textContent = labelFor(
        '工作空间加载失败，请刷新页面重试。',
        'Could not load the workspace. Please reload.',
        '工作空間載入失敗，請重新整理頁面。',
      );
  }
}
const root = document.getElementById('root');
if (root) void mount(root);
