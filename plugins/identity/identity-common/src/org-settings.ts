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
export function organizationMailReady(config: OrganizationMailConfig | null, smtp: boolean, http: boolean) {
  return (
    !!config?.fromAddress &&
    (config.provider === 'smtp' ? !!config.smtpHost && (!config.smtpUser || smtp) : !!config.endpointUrl && http)
  );
}
