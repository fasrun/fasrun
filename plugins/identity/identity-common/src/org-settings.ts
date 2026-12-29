export type Watermark = { name: boolean; email: boolean; custom: string; opacity: number };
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
export function watermarkText(mark: Watermark, name: string, email: string) {
  return [mark.name && name, mark.email && email, mark.custom].filter(Boolean).join(' ');
}
