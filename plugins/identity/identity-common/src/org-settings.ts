export type Watermark = {
  timestamp?: boolean | undefined;
  name: boolean;
  email: boolean;
  custom: string;
  opacity: number;
};
export type MemberSecurity = {
  passwordDays: number | null;
  idleMinutes: number | null;
  durationHours: number | null;
  twoStep: boolean;
  maskEmail: boolean;
  searchOnly: boolean;
  projectOnly: boolean;
};
export type AccountProviders = { feishu?: boolean | undefined; slack?: boolean | undefined };
export const defaultWatermark: Watermark = { name: true, email: true, custom: '', opacity: 6 };
export const defaultMemberSecurity: MemberSecurity = {
  passwordDays: null,
  idleMinutes: null,
  durationHours: null,
  twoStep: false,
  maskEmail: false,
  searchOnly: false,
  projectOnly: false,
};
export function watermarkText(mark: Watermark, name: string, email: string, timeText?: string) {
  return [mark.name && name, mark.email && email, mark.custom, mark.timestamp && timeText].filter(Boolean).join(' ');
}

export interface OrganizationMailConfig {
  provider: 'smtp' | 'http_api';
  smtpHost?: string;
  smtpPort?: number;
  smtpSecurity?: 'tls' | 'starttls' | 'none';
  smtpUser?: string | undefined;
  endpointUrl?: string;
  httpPreset?: 'generic_webhook' | 'resend';
  httpAuthHeader?: string;
  fromAddress: string;
  replyTo?: string | null | undefined;
  lastTestStatus?: 'ok' | 'failed';
  lastTestAt?: string;
  lastTestDurationMs?: number;
  lastTestRecipient?: string;
  lastTestError?: string | null;
}
export function mailCredentialTargetChanged(previous: OrganizationMailConfig | null, next: OrganizationMailConfig) {
  if (previous?.provider !== next.provider) return true;
  return next.provider === 'smtp'
    ? previous.smtpHost !== next.smtpHost ||
        previous.smtpPort !== next.smtpPort ||
        previous.smtpSecurity !== next.smtpSecurity
    : previous.endpointUrl !== next.endpointUrl || previous.httpPreset !== next.httpPreset;
}

export function organizationMailReady(config: OrganizationMailConfig | null, smtp: boolean, http: boolean) {
  if (!config?.fromAddress) return false;
  if (config.provider === 'http_api') return !!config.endpointUrl && http;
  const user = !!config.smtpUser?.trim();
  return !!config.smtpHost && (config.smtpSecurity === 'none' ? !user && !smtp : user === smtp);
}
