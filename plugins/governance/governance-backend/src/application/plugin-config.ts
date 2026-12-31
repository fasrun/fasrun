import { ErrorCodes, FasrunError } from '@fasrun/contracts-core';
import type { UpsertPluginConfigInput } from '@fasrun/plugin-governance-common';
import { z } from 'zod';
function invalid(detail: string): never {
  throw new FasrunError(ErrorCodes.VALIDATION_FAILED, detail);
}
const fields = z.array(
  z.object({
    key: z
      .string()
      .min(1)
      .max(120)
      .refine((k) => !['__proto__', 'constructor', 'prototype'].includes(k)),
    type: z.enum(['string', 'boolean', 'number', 'enum', 'string_array', 'secret']),
    description: z.string().optional(),
    secret: z.boolean().optional(),
    enumValues: z.array(z.string()).optional(),
    maxLength: z.number().positive().optional(),
    defaultValue: z.unknown().optional(),
    scopes: z.array(z.string()).optional(),
    overridable: z.boolean().optional(),
  }),
);
const manifestShape = z.object({
  displayName: z.string().optional(),
  capabilities: z.array(z.union([z.string(), z.object({ extensionPoint: z.string() })])).optional(),
  permissionPoints: z
    .array(
      z.object({ code: z.string().min(1).max(120), suggestedRoles: z.array(z.string().min(1).max(80)).optional() }),
    )
    .optional(),
  permissions: z.object({ outboundDomains: z.array(z.string()).optional() }).optional(),
});
export function configFields(manifest: Readonly<Record<string, unknown>>) {
  if (!manifestShape.safeParse(manifest).success) invalid('插件清单中的能力或权限声明不合法');
  const parsed = fields.safeParse(manifest['configSchema'] ?? []);
  if (!parsed.success) invalid('插件配置字段声明不合法');
  const keys = new Set<string>();
  for (const f of parsed.data) {
    if (keys.has(f.key)) invalid('配置字段重复');
    keys.add(f.key);
    if ((f.secret || f.type === 'secret') && f.defaultValue !== undefined && f.defaultValue !== '')
      invalid('清单不可预填密钥');
  }
  return parsed.data;
}
export function safeLinks(raw: unknown) {
  if (typeof raw !== 'string') return [];
  return raw
    .split(/\r?\n/)
    .flatMap((line) => {
      const sep = line.indexOf('|'),
        label = line.slice(0, sep).trim(),
        url = line.slice(sep + 1).trim();
      if (sep < 1 || !label || /[\s\\]/u.test(url)) return [];
      if (url.startsWith('/') && !url.startsWith('//')) return [{ label, url }];
      if (!/^https:\/\/[^/]/i.test(url)) return [];
      try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && !parsed.username && !parsed.password
          ? [{ label, url: parsed.href }]
          : [];
      } catch {
        return [];
      }
    })
    .slice(0, 6);
}
export function validateConfig(
  manifest: Readonly<Record<string, unknown>>,
  orgId: string,
  input: UpsertPluginConfigInput,
) {
  if (input.scopeType === 'organization' && input.scopeRefId !== orgId) invalid('组织范围不匹配');
  const schema = configFields(manifest);
  for (const [k, v] of Object.entries(input.values)) {
    const f = schema.find((item) => item.key === k);
    if (!f) invalid('配置字段未声明');
    if (
      (f.secret || f.type === 'secret') &&
      (typeof v !== 'string' || (v !== '' && !/^[a-zA-Z][a-zA-Z0-9_.:/-]{0,127}$/.test(v)))
    )
      invalid('仅允许填写网关凭据引用名');
    if (
      f.type === 'string_array'
        ? !Array.isArray(v) || v.some((x) => typeof x !== 'string')
        : typeof v !== (['string', 'secret', 'enum'].includes(f.type) ? 'string' : f.type)
    )
      invalid('配置字段类型不正确');
    if (
      typeof v === 'string' &&
      ((f.maxLength && [...v].length > f.maxLength) || (f.enumValues && !f.enumValues.includes(v)))
    )
      invalid('配置值超出允许范围');
    if (manifest['builtIn'] && typeof v === 'number' && (!Number.isSafeInteger(v) || v < 1)) invalid('请输入正整数');
    if (
      manifest['builtIn'] &&
      k === 'quickLinks' &&
      typeof v === 'string' &&
      v.split(/\r?\n/).filter((x) => x.trim()).length > 6
    )
      invalid('快捷链接最多 6 条');
    if (manifest['builtIn']) {
      if (
        (k === 'apiKeyRef' || k === 'webhookSecretRef') &&
        typeof v === 'string' &&
        v.toLowerCase().startsWith('feishu:')
      )
        invalid('Linear 不支持飞书应用凭据');
      if (k === 'webhookSecretRef' && input.scopeType !== 'organization') invalid('Webhook 验签凭据仅支持组织级配置');
      if ((k === 'appToken' || k === 'tableId') && typeof v === 'string' && v && !/^[a-zA-Z0-9_-]{4,128}$/.test(v))
        invalid('多维表格标识不合法');
      if (k === 'timeoutSeconds' && Number(v) > 120) invalid('超时不能超过 120 秒');
      if (k === 'minQualityGrade' && !/^[A-E]$/.test(String(v))) invalid('最低评级应为 A 到 E');
      if (
        k === 'catalogManifestPath' &&
        (!/^(?:[\w.-]+\/)*[\w.-]+\.ya?ml$/.test(String(v)) ||
          String(v).split('/').includes('..') ||
          String(v).length > 256)
      )
        invalid('请输入仓库内的 YAML 相对路径');
    }
    if (manifest['builtIn'] && k === 'endpointUrl' && typeof v === 'string' && v) {
      let url: URL;
      try {
        url = new URL(v);
      } catch {
        invalid('请输入有效门禁地址');
      }
      const allowed = (manifest['permissions'] as { outboundDomains: string[] }).outboundDomains;
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.hash ||
        [...url.searchParams.keys()].some((key) => /token|pass(word)?|api[_-]?key|secret|authorization/i.test(key)) ||
        !allowed.includes(url.hostname)
      )
        invalid('门禁地址须使用 HTTPS 且符合出站白名单');
    }
  }
}
