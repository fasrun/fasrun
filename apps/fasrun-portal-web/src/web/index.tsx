// FASRUN-PORTAL-WEB browser entry assembling B1/B2/B7/B16/B17/B18/B20 plugins on Xinghe Tech dataset (SF-7 T008, D-1, D-8).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { XINGHE_ORG_MAIN_ID } from '@fasrun/plugin-entry-web';
import { PortalWorkbenchApp, type PortalRolePreset } from './PortalWorkbenchApp.js';

const VALID_ROLES = new Set<PortalRolePreset>(['team_lead', 'member', 'viewer', 'org_admin']);

function BrowserApp() {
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

  return (
    <PortalWorkbenchApp
      initialPath={initialPath}
      initialTheme={initialTheme}
      initialOrgId={initialOrgId}
      initialTeamId={initialTeamId}
      rolePreset={rolePreset}
      {...(mobileViewport !== undefined ? { mobileViewport } : {})}
      initialCommandPaletteOpen={initialCommandPaletteOpen}
      initialAssistantOpen={initialAssistantOpen}
      initialSearchQuery={initialSearchQuery}
      syncBrowserUrl
    />
  );
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <BrowserApp />
    </StrictMode>,
  );
}
