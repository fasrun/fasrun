import type { Watermark, MemberSecurity } from './org-settings.js';
// OAuth 2.0 device authorization confirmation, scope switcher, and About Fasrun (B20) contracts (SF-7 T002, D-2, R-identity-006).
import type { BuiltInRoleCode } from './rbac.js';

export type DeviceAuthStatus = 'pending' | 'approved' | 'denied' | 'consumed' | 'expired';

export interface DeviceAuthStartRequest {
  readonly clientId: string;
  readonly clientName?: string;
  readonly scopes: readonly string[];
  readonly audience?: string;
}

export interface DeviceAuthStartResponse {
  readonly deviceCode: string;
  readonly userCode: string;
  readonly verificationUri: string;
  readonly verificationUriComplete: string;
  readonly clientId: string;
  readonly clientName: string;
  readonly scopes: readonly string[];
  readonly expiresIn: number;
  readonly interval: number;
  readonly status: 'pending';
}

export interface DeviceAuthConfirmRequest {
  readonly userCode: string;
  readonly decision: 'approve' | 'deny';
  readonly orgId?: string;
}

export interface DeviceAuthConfirmResponse {
  readonly userCode: string;
  readonly clientId: string;
  readonly clientName: string;
  readonly scopes: readonly string[];
  readonly status: 'approved' | 'denied';
  readonly confirmedBy: string;
  readonly confirmedAt: string;
}

export interface DeviceAuthTokenRequest {
  readonly deviceCode: string;
  readonly clientId: string;
}

export interface DeviceAuthTokenSuccessResponse {
  readonly access_token: string;
  readonly token_type: 'Bearer';
  readonly expires_in: number;
  readonly scope: string;
  readonly audience: string;
  readonly org_id: string;
}

export type DeviceAuthTokenErrorCode =
  'authorization_pending' | 'access_denied' | 'expired_token' | 'invalid_grant' | 'unauthorized_client';

export interface DeviceAuthTokenErrorResponse {
  readonly error: DeviceAuthTokenErrorCode;
  readonly error_description: string;
}

export type DeviceAuthTokenResult =
  | { readonly ok: true; readonly status: 200; readonly payload: DeviceAuthTokenSuccessResponse }
  | { readonly ok: false; readonly status: 400 | 403; readonly payload: DeviceAuthTokenErrorResponse };

/** Roles that grant access to management console (C1-C3 / admin) scopes. */
export const ADMIN_CONSOLE_ROLE_CODES: readonly BuiltInRoleCode[] = [
  'platform_admin',
  'platform_auditor',
  'org_admin',
  'budget_admin',
  'security_admin',
  'org_auditor',
  'env_template_admin',
  'operator',
  'team_lead',
] as const;

const ADMIN_CONSOLE_ROLE_SET: ReadonlySet<string> = new Set(ADMIN_CONSOLE_ROLE_CODES);

export function isAdminConsoleRole(role: BuiltInRoleCode): boolean {
  return ADMIN_CONSOLE_ROLE_SET.has(role);
}

export interface ScopeTeamEntry {
  readonly logoVersion?: number | null;
  readonly teamId: string;
  readonly name: string;
  readonly slug: string;
  readonly roles: readonly BuiltInRoleCode[];
}

export interface ScopeOrganizationEntry {
  readonly memberName: string;
  readonly timezone: string;
  readonly logoVersion?: number | null;
  readonly watermarkEnabled?: boolean;
  readonly watermark?: Watermark;
  readonly memberSecurity?: MemberSecurity;
  readonly orgId: string;
  readonly name: string;
  readonly slug: string;
  readonly memberId: string;
  readonly orgRoles: readonly BuiltInRoleCode[];
  readonly allTeamsOption: boolean;
  readonly teams: readonly ScopeTeamEntry[];
}

export interface AccessibleScopesResponse {
  readonly currentOrgId: string;
  readonly currentTeamId: string | null;
  readonly workbenchScopes: readonly ScopeOrganizationEntry[];
  readonly adminScopes: readonly ScopeOrganizationEntry[];
}

export interface ResolvedRequestScope {
  readonly orgId: string;
  readonly memberId: string;
  readonly teamId: string | null;
  readonly roles: readonly BuiltInRoleCode[];
}

export interface ThirdPartyLicenseEntry {
  readonly name: string;
  readonly version: string;
  readonly license: string;
  readonly repository?: string;
}

export interface AboutNodeVersionPolicy {
  readonly minSupportedVersion: string;
  readonly maxSupportedVersion?: string;
}

export interface AboutMemberNode {
  readonly nodeId: string;
  readonly name: string;
  readonly status: string;
  readonly version: string;
  readonly compatible: boolean;
  readonly upgradeHint?: string;
}

export interface AboutFasrunResponse {
  readonly productName: 'Fasrun 帆驭';
  readonly productVersion: string;
  readonly license: 'AGPL-3.0-only';
  readonly sourceCodeUrl: string;
  readonly docsUrl: 'https://fasrun.dev';
  readonly nodeVersionPolicy: AboutNodeVersionPolicy;
  readonly memberNodes: readonly AboutMemberNode[];
  readonly thirdPartyLicenses: readonly ThirdPartyLicenseEntry[];
  readonly thirdPartyLicensesGeneratedAt: string;
}
