// Frontend plugin extension contracts and runtime context (SF-7 T001, D-1, R-platform-019).
import type { ReactNode } from 'react';

export type FrontendSurface = 'workbench' | 'admin';
export type DetailTargetKind = 'work' | 'execution' | 'node';

export interface FrontendRuntimeContext {
  readonly orgId: string;
  readonly teamId: string | null;
  readonly memberId: string;
  readonly memberDisplayName: string;
  readonly effectivePermissions: ReadonlySet<string>;
  readonly hasTeamRole: boolean;
  readonly theme: 'light' | 'dark';
  readonly currentPath: string;
  hasPermission(permission: string): boolean;
  navigate(path: string): void;
}

interface BaseFrontendExtension {
  readonly id: string;
  readonly requiredPermissions: readonly string[];
  /** Third-party plugins cannot request replacement of built-in components (enforced by @fasrun/frontend-app). */
  readonly replacesBuiltInId?: string;
}

export interface PageExtension extends BaseFrontendExtension {
  readonly kind: 'page';
  readonly surface: FrontendSurface;
  readonly path: string;
  readonly title: string;
  readonly render: (ctx: FrontendRuntimeContext) => ReactNode;
}

export interface NavItemExtension extends BaseFrontendExtension {
  readonly icon?: string;
  readonly semanticGroup?: string;
  readonly hiddenInSidebar?: boolean;
  readonly kind: 'nav_item';
  readonly surface: FrontendSurface;
  readonly group: string;
  readonly label: string;
  readonly path: string;
  readonly order?: number;
  readonly badgeCount?: (ctx: FrontendRuntimeContext) => number | undefined;
}

export interface WorkbenchCardExtension extends BaseFrontendExtension {
  readonly kind: 'workbench_card';
  readonly title: string;
  readonly description?: string;
  readonly defaultEnabled?: boolean;
  readonly order?: number;
  readonly render: (ctx: FrontendRuntimeContext) => ReactNode;
}

export interface DetailTabExtension extends BaseFrontendExtension {
  readonly kind: 'detail_tab';
  readonly target: DetailTargetKind;
  readonly tabKey: string;
  readonly label: string;
  readonly order?: number;
  readonly render: (ctx: FrontendRuntimeContext, entityId: string) => ReactNode;
}

export type FrontendExtension = PageExtension | NavItemExtension | WorkbenchCardExtension | DetailTabExtension;

export interface FrontendPluginManifest {
  readonly id: string;
  readonly displayName: string;
  readonly version: string;
  /** Only first-party Fasrun core plugins assembled by FASRUN-PORTAL-WEB may set isBuiltIn: true. */
  readonly isBuiltIn?: boolean;
  /** External origins explicitly declared by this plugin to be allowlisted in Content-Security-Policy. */
  readonly externalOrigins?: readonly string[];
  readonly extensions: readonly FrontendExtension[];
}

export function createFrontendPlugin(manifest: FrontendPluginManifest): FrontendPluginManifest {
  return manifest;
}

export function createPageExtension(ext: Omit<PageExtension, 'kind'>): PageExtension {
  return { kind: 'page', ...ext };
}

export function createNavItemExtension(ext: Omit<NavItemExtension, 'kind'>): NavItemExtension {
  return { kind: 'nav_item', ...ext };
}

export function createWorkbenchCardExtension(ext: Omit<WorkbenchCardExtension, 'kind'>): WorkbenchCardExtension {
  return { kind: 'workbench_card', ...ext };
}

export function createDetailTabExtension(ext: Omit<DetailTabExtension, 'kind'>): DetailTabExtension {
  return { kind: 'detail_tab', ...ext };
}

/** Returns true iff every required permission is present in the server-evaluated effective permission set. */
export function hasAllPermissions(
  effectivePermissions: ReadonlySet<string>,
  requiredPermissions: readonly string[],
): boolean {
  for (const perm of requiredPermissions) {
    if (!effectivePermissions.has(perm)) return false;
  }
  return true;
}
export * from './ui-contract.js';
