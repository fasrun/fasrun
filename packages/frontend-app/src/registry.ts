// Frontend application registry enforcing non-overridable built-in components and server-authz visibility (SF-7 T001, D-1, R-platform-019.S2, TC-PLG-008).
import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import {
  allowedExtensionSlot,
  hasAllPermissions,
  type DetailTabExtension,
  type DetailTargetKind,
  type FrontendPluginManifest,
  type FrontendSurface,
  type NavItemExtension,
  type PageExtension,
  type WorkbenchCardExtension,
} from '@fasrun/frontend-plugin-api';
import { protectExtensions } from './plugin-boundary.js';
import { buildPortalCspHeader, normalizeDeclaredOrigin } from './csp.js';

/** Reserved built-in portal route paths that third-party plugins may NEVER replace or hijack. */
export const BUILT_IN_RESERVED_PATHS: ReadonlySet<string> = new Set([
  '/',
  '/works',
  '/works/new',
  '/todos',
  '/notifications',
  '/search',
  '/specs',
  '/knowledge',
  '/repos',
  '/machines',
  '/insights/analytics',
  '/insights/costs',
  '/insights/activity',
  '/settings',
  '/about',
  '/specimen',
  '/admin',
  '/admin/execution-policy',
  '/admin/execution-governance',
  '/admin/dispatch',
  '/admin/traces',
  '/admin/nodes',
  '/admin/members',
  '/admin/plugins',
  '/admin/budgets',
  '/admin/workflows',
  '/admin/team/workflows',
  '/admin/variables',
  '/admin/notifications',
  '/admin/ai-employees',
  '/admin/config-migration',
  '/admin/audit',
  '/admin/security-policies',
  '/admin/integrations',
  '/admin/open-access',
  '/admin/proactive-governance',
  '/admin/proactive',
  '/admin/env-templates',
  '/admin/merge-rules',
  '/admin/platform/orgs',
  '/admin/platform/settings',
  '/admin/platform/telemetry',
  '/admin/platform/releases',
  '/admin/platform/backups',
  '/admin/platform/audit',
]);

/** Reserved built-in component/extension IDs that third-party plugins may NEVER override. */
export const BUILT_IN_PROTECTED_IDS: ReadonlySet<string> = new Set([
  'core.shell',
  'core.sidebar',
  'core.topbar',
  'core.statusbar',
  'core.workbench.home',
  'core.workbench.works',
  'core.workbench.works.new',
  'core.workbench.todos',
  'core.workbench.notifications',
  'core.workbench.search',
  'core.workbench.specs',
  'core.workbench.knowledge',
  'core.workbench.repos',
  'core.workbench.machines',
  'core.workbench.insights.analytics',
  'core.workbench.insights.costs',
  'core.workbench.insights.activity',
  'core.workbench.settings',
  'core.workbench.about',
  'core.workbench.specimen',
  'core.admin.execution-policy',
  'core.admin.execution-governance',
  'core.admin.dispatch',
  'core.admin.traces',
  'core.admin.nodes',
  'core.admin.plugins',
  'core.admin.proactive',
  'core.admin.merge_rules',
  'core.platform.orgs',
  'core.platform.settings',
  'core.platform.telemetry',
  'core.platform.releases',
  'core.platform.backups',
]);

export type PageResolution =
  | { readonly status: 'ok'; readonly page: PageExtension }
  | { readonly status: 'forbidden'; readonly page: PageExtension }
  | { readonly status: 'not_found' };

export interface FrontendAppRegistry {
  registerPlugin(manifest: FrontendPluginManifest): void;
  listPlugins(): readonly FrontendPluginManifest[];
  getVisibleNavItems(surface: FrontendSurface, effectivePermissions: ReadonlySet<string>): readonly NavItemExtension[];
  getVisiblePlatformNavItems(effectivePermissions: ReadonlySet<string>): readonly NavItemExtension[];
  getVisibleWorkbenchCards(effectivePermissions: ReadonlySet<string>): readonly WorkbenchCardExtension[];
  getVisibleDetailTabs(
    target: DetailTargetKind,
    effectivePermissions: ReadonlySet<string>,
  ): readonly DetailTabExtension[];
  resolvePage(path: string, effectivePermissions: ReadonlySet<string>): PageResolution;
  canAccessAdminConsole(effectivePermissions: ReadonlySet<string>): boolean;
  canAccessPlatformSettings(effectivePermissions: ReadonlySet<string>): boolean;
  canShowCreateWorkAction(effectivePermissions: ReadonlySet<string>): boolean;
  canShowGlobalStatusBar(effectivePermissions: ReadonlySet<string>, hasTeamRole: boolean): boolean;
  buildCspHeader(extraOrigins?: readonly string[]): string;
}

function normalizeRoutePath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLead = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLead.replace(/\/+$/, '');
}

const ADMIN_CONSOLE_PERMISSIONS = [
  'observe.view',
  'node.view',
  'schedule.dispatch',
  'dispatch.view',
  'member.manage',
  'automation.manage',
  'security.manage',
  'platform.manage',
] as const;

function canVisit(permissions: ReadonlySet<string>, item: { path: string; requiredPermissions: readonly string[] }) {
  if (
    item.path === '/todos' &&
    ['plugin.security_review', 'plugin.approve', 'policy.confirm'].some((p) => permissions.has(p))
  )
    return true;
  return hasAllPermissions(permissions, item.requiredPermissions);
}
export function createFrontendAppRegistry(initialPlugins: readonly FrontendPluginManifest[] = []): FrontendAppRegistry {
  const plugins = new Map<string, FrontendPluginManifest>();
  const builtInExtensionIds = new Set<string>(BUILT_IN_PROTECTED_IDS);
  const builtInPaths = new Set<string>(BUILT_IN_RESERVED_PATHS);
  const allExtensionIds = new Set<string>();
  const pagesByPath = new Map<string, PageExtension>();
  const navItems: NavItemExtension[] = [];
  const workbenchCards: WorkbenchCardExtension[] = [];
  const detailTabs: DetailTabExtension[] = [];

  function registerPlugin(manifest: FrontendPluginManifest): void {
    if (plugins.has(manifest.id)) {
      throw new FasrunError(ErrorCodes.CONFLICT, `Frontend plugin "${manifest.id}" is already registered`, {
        problemCode: 'frontend.duplicate_plugin',
        pluginId: manifest.id,
      });
    }

    // Validate all declared external origins up front.
    for (const origin of manifest.externalOrigins ?? []) {
      normalizeDeclaredOrigin(origin);
    }

    const isBuiltIn = manifest.isBuiltIn === true;

    // Validate every extension before mutating registry state (atomic plugin registration).
    for (const ext of manifest.extensions) {
      if (!isBuiltIn && ext.replacesBuiltInId !== undefined) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Frontend plugin "${manifest.id}" cannot replace built-in component "${ext.replacesBuiltInId}"`,
          {
            problemCode: 'frontend.builtin_override_forbidden',
            pluginId: manifest.id,
            targetId: ext.replacesBuiltInId,
          },
        );
      }

      if (!isBuiltIn && builtInExtensionIds.has(ext.id)) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          `Frontend plugin "${manifest.id}" attempted to override protected built-in extension "${ext.id}"`,
          {
            problemCode: 'frontend.builtin_override_forbidden',
            pluginId: manifest.id,
            extensionId: ext.id,
          },
        );
      }

      if (allExtensionIds.has(ext.id)) {
        throw new FasrunError(ErrorCodes.CONFLICT, `Duplicate frontend extension id "${ext.id}"`, {
          problemCode: 'frontend.duplicate_extension',
          pluginId: manifest.id,
          extensionId: ext.id,
        });
      }

      if (ext.kind === 'page') {
        const normalizedPath = normalizeRoutePath(ext.path);
        if (!isBuiltIn && builtInPaths.has(normalizedPath)) {
          throw new FasrunError(
            ErrorCodes.FORBIDDEN,
            `Frontend plugin "${manifest.id}" cannot replace built-in route "${normalizedPath}"`,
            {
              problemCode: 'frontend.builtin_override_forbidden',
              pluginId: manifest.id,
              path: normalizedPath,
            },
          );
        }
        if (pagesByPath.has(normalizedPath)) {
          throw new FasrunError(ErrorCodes.CONFLICT, `Frontend route "${normalizedPath}" is already registered`, {
            problemCode: 'frontend.duplicate_route',
            pluginId: manifest.id,
            path: normalizedPath,
          });
        }
      }
      if (
        !isBuiltIn &&
        (!allowedExtensionSlot(ext) || (ext.kind === 'nav_item' && builtInPaths.has(normalizeRoutePath(ext.path))))
      ) {
        throw new FasrunError(
          ErrorCodes.FORBIDDEN,
          'Third-party plugins must use workbench extension slots and the extensions navigation group. Configure via configSchema.',
          { problemCode: 'frontend.slot_forbidden', pluginId: manifest.id, extensionId: ext.id },
        );
      }
    }

    // Commit only validated, protected renderers, including those exposed by listPlugins.
    const registered = isBuiltIn ? manifest : protectExtensions(manifest);
    plugins.set(registered.id, registered);
    for (const ext of registered.extensions) {
      allExtensionIds.add(ext.id);
      if (isBuiltIn) {
        builtInExtensionIds.add(ext.id);
      }
      if (ext.kind === 'page') {
        const normalizedPath = normalizeRoutePath(ext.path);
        if (isBuiltIn) builtInPaths.add(normalizedPath);
        pagesByPath.set(normalizedPath, { ...ext, path: normalizedPath });
      } else if (ext.kind === 'nav_item') {
        navItems.push({ ...ext, path: normalizeRoutePath(ext.path) });
      } else if (ext.kind === 'workbench_card') {
        workbenchCards.push(ext);
      } else {
        detailTabs.push(ext);
      }
    }
  }

  for (const plugin of initialPlugins) {
    registerPlugin(plugin);
  }

  return {
    registerPlugin,
    listPlugins() {
      return [...plugins.values()];
    },
    getVisibleNavItems(surface, effectivePermissions) {
      return navItems
        .filter((item) => item.surface === surface && canVisit(effectivePermissions, item))
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    },
    getVisiblePlatformNavItems(effectivePermissions) {
      return navItems
        .filter(
          (item) =>
            item.surface === 'admin' &&
            item.group === 'platform' &&
            hasAllPermissions(effectivePermissions, item.requiredPermissions),
        )
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    },
    getVisibleWorkbenchCards(effectivePermissions) {
      return workbenchCards
        .filter((card) => hasAllPermissions(effectivePermissions, card.requiredPermissions))
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    },
    getVisibleDetailTabs(target, effectivePermissions) {
      return detailTabs
        .filter((tab) => tab.target === target && hasAllPermissions(effectivePermissions, tab.requiredPermissions))
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    },
    resolvePage(path, effectivePermissions) {
      const normalized = normalizeRoutePath(path);
      const page = pagesByPath.get(normalized);
      if (!page) return { status: 'not_found' };
      if (!canVisit(effectivePermissions, page)) {
        return { status: 'forbidden', page };
      }
      return { status: 'ok', page };
    },
    canAccessAdminConsole(effectivePermissions) {
      if (ADMIN_CONSOLE_PERMISSIONS.some((p) => effectivePermissions.has(p))) return true;
      return navItems.some(
        (item) => item.surface === 'admin' && hasAllPermissions(effectivePermissions, item.requiredPermissions),
      );
    },
    canAccessPlatformSettings(effectivePermissions) {
      return navItems.some(
        (item) =>
          item.surface === 'admin' &&
          item.group === 'platform' &&
          hasAllPermissions(effectivePermissions, item.requiredPermissions),
      );
    },
    canShowCreateWorkAction(effectivePermissions) {
      return effectivePermissions.has('work.create');
    },
    canShowGlobalStatusBar(effectivePermissions, hasTeamRole) {
      return effectivePermissions.has('observe.view') || hasTeamRole;
    },
    buildCspHeader(extraOrigins) {
      return buildPortalCspHeader([...plugins.values()], extraOrigins ? { extraOrigins } : undefined);
    },
  };
}
