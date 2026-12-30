import { registrationOptions } from './connector-management.js';
import { z } from 'zod';

const name = z.string().trim().min(1).max(120);
const secret = z.string().trim().min(1).max(4096);
export const jiraCloudSite = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.atlassian\.net\/?$/)
  .transform((site) => site.replace(/\/$/, ''));
export const jiraProjectKey = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_]{1,32}$/)
  .toUpperCase();

export const collaborationRegistration = z.discriminatedUnion('provider', [
  z.strictObject({
    provider: z.literal('jira'),
    name,
    ...registrationOptions,
    siteUrl: jiraCloudSite,
    accountEmail: z.email().max(254),
    projectKey: jiraProjectKey,
    botAccountId: z.string().trim().min(1).max(200).optional(),
    teamId: z.string().trim().min(1).max(128).optional(),
    token: secret.regex(/^\S+$/),
    webhookSecret: secret,
  }),
  z.strictObject({
    provider: z.literal('feishu'),
    name,
    ...registrationOptions,
    appId: z.string().trim().min(1).max(128).regex(/^\S+$/),
    appSecret: secret,
    verificationToken: secret,
    encryptKey: secret.optional(),
    scope: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(/^[\w.:-]+$/),
  }),
]);
export type CollaborationRegistration = z.infer<typeof collaborationRegistration>;
