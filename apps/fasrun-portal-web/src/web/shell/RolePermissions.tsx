import {
  Alert,
  FormError,
  Checkbox,
  Input,
  Button,
  Check,
  Copy,
  Dialog,
  Search,
  Shield,
  useFasrunLocale,
} from '@fasrun/ui';
import { PERMISSION_POINTS, type PermissionPoint } from '@fasrun/plugin-identity-common';
import { Fragment, useState } from 'react';

const groups = {
  work: ['协作与工作流', 'Collaboration & workflow'],
  knowledge: ['知识库与代码仓', 'Knowledge & repositories'],
  insight: ['洞察、调度与成本', 'Insights, scheduling & costs'],
  org: ['组织、治理与安全', 'Organization, governance & security'],
  review: ['规格、评审与发布', 'Specifications, reviews & releases'],
  platform: ['平台与执行环境', 'Platform & runtime'],
  other: ['其他权限', 'Additional permissions'],
} as const;
type Group = keyof typeof groups;
type Entry = readonly [Group, string, string, string?];
const catalog: Record<PermissionPoint, Entry> = {
  'work.view': ['work', '查看工作项与执行进度', 'View work and execution progress', '查看工作項與執行進度'],
  'work.create': ['work', '创建并指派新工作项', 'Create and assign work', '建立並指派新工作項'],
  'work.answer': ['work', '响应执行器提问与澄清', 'Answer runner questions', '回應執行器提問與澄清'],
  'work.intervene': ['work', '人工介入或中止运行中任务', 'Intervene in running tasks'],
  'work.transfer': ['work', '转交工作项负责人', 'Transfer ownership'],
  'knowledge.edit': ['knowledge', '编辑团队知识库与工作流文档', 'Edit team knowledge and workflows'],
  'repo.settings': ['knowledge', '管理关联代码仓配置与分支保护', 'Manage repositories and branch protection'],
  'automation.manage': ['knowledge', '配置自动化流水线与触发规则', 'Manage automations and triggers'],
  'merge.auto_rule': ['knowledge', '管理自动合并条件与准入策略', 'Manage auto-merge rules'],
  'insight.usage_view': ['insight', '查看团队效能与用量洞察', 'View team usage insights'],
  'schedule.dispatch': ['insight', '配置任务调度优先级与机器分配', 'Manage scheduling and assignment'],
  'observe.view': ['insight', '查看系统观测日志与健康状态', 'View logs and health', '查看系統觀測日誌與健康狀態'],
  'cost.view': ['insight', '查看 Token 消耗与组织账单成本', 'View usage and costs'],
  'budget.release': ['insight', '批准预算放行', 'Approve budget releases'],
  'budget.manage': ['insight', '管理预算与额度', 'Manage budgets'],
  'member.manage': ['org', '管理组织成员与角色分配', 'Manage members and roles'],
  'policy.propose': ['org', '起草并提交治理策略提案', 'Propose governance policies'],
  'policy.confirm': ['org', '确认治理策略变更', 'Confirm policy changes'],
  'plugin.request': ['org', '申请安装新的扩展与 MCP 插件', 'Request plugins'],
  'plugin.security_review': ['org', '评审插件安全性', 'Review plugin security'],
  'plugin.approve': ['org', '审批并启用组织级插件', 'Approve plugins'],
  'integration.manage': ['org', '管理上游渠道、连接器与三方集成', 'Manage integrations'],
  'service_account.manage': ['org', '管理服务账号与机器接入凭证', 'Manage service accounts'],
  'audit.view': ['org', '查阅操作审计日志', 'View audit logs'],
  'spec.approve_requirements': ['review', '审批需求规格', 'Approve requirements'],
  'spec.approve_design': ['review', '审批设计规格', 'Approve designs'],
  'pr.review': ['review', '评审代码变更', 'Review pull requests'],
  'pr.merge': ['review', '合并代码变更', 'Merge pull requests'],
  'ci.release': ['review', '批准 CI 放行', 'Approve CI releases'],
  'machine.own': ['platform', '管理本人的执行机器', 'Manage personal runners'],
  'telemetry.manage': ['platform', '管理遥测设置', 'Manage telemetry'],
  'platform.upgrade': ['platform', '管理平台升级', 'Manage upgrades'],
  'platform.backup_view': ['platform', '查看平台备份', 'View backups'],
  'env_template.manage': ['platform', '管理执行环境模板', 'Manage environment templates'],
  'org.provision': ['platform', '开通组织', 'Provision organizations'],
};
const known = new Map<string, Entry>(PERMISSION_POINTS.map((key) => [key, catalog[key]]));

export function permissionDescription(key: string, locale: string) {
  const entry = known.get(key);
  if (locale === 'en') return entry?.[2] ?? 'Additional permission';
  if (locale === 'zh-TW') return entry?.[3] ?? entry?.[1] ?? '擴充權限';
  return entry?.[1] ?? '扩展权限';
}

export function RolePermissions({
  summary,
  permissions,
  admin,
  close,
}: {
  summary: string;
  permissions: ReadonlySet<string>;
  admin: boolean;
  close: () => void;
}) {
  const locale = useFasrunLocale();
  const en = locale === 'en';
  const [search, setSearch] = useState('');
  const [only, setOnly] = useState(false);
  const [raw, setRaw] = useState(false);
  const [copied, setCopied] = useState<boolean>();
  const query = search.trim().toLowerCase();
  const granted = [...permissions];
  // A grant changes card state, never the set of built-in permissions on display.
  const keys = [...new Set([...PERMISSION_POINTS, ...granted])];
  const entries = keys.map((key) => {
    const entry = known.get(key);
    return {
      key,
      group: entry?.[0] ?? 'other',
      desc: permissionDescription(key, locale),
      granted: permissions.has(key),
    };
  });
  const matches = granted.filter((key) => key.toLowerCase().includes(query));
  const sections = (Object.keys(groups) as Group[])
    .map((group) => {
      const all = entries.filter((e) => e.group === group);
      const items = all.filter(
        (e) => (!only || e.granted) && (e.key.toLowerCase().includes(query) || e.desc.toLowerCase().includes(query)),
      );
      return { group, total: all.length, count: all.filter((e) => e.granted).length, items };
    })
    .filter((g) => g.items.length);
  async function copy(key?: string) {
    try {
      await navigator.clipboard.writeText(key ?? granted.join(' · '));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  const placeholder = en ? 'Search permissions or descriptions' : '搜索权限标识或中文说明...';
  return (
    <Dialog
      title={en ? 'Roles & permissions' : '角色与权限'}
      large
      testId="profile-roles"
      icon={<Shield size={18} color="var(--fasrun-color-accent)" aria-hidden="true" />}
      onClose={close}
      footer={
        <>
          <Button disabled={!granted.length} onClick={() => void copy()}>
            <Copy size={14} />
            {en ? 'Copy all permission keys' : '复制全部权限标识'}
          </Button>
          <Button variant="primary" onClick={close}>
            {en ? 'Close' : '关闭'}
          </Button>
        </>
      }
    >
      <Alert className="prm-banner" density="compact" tone="info">
        <div>
          <strong>{summary}</strong>
          <span>
            {granted.length} / {keys.length} {en ? 'permissions' : '项权限'}
          </span>
        </div>
        {en
          ? 'Permissions are synced from your organization. Contact an administrator to request changes.'
          : '权限由组织身份（飞书 + Keycloak）同步，如需变更请联系组织管理员'}
      </Alert>
      <div className="prm-toolbar">
        <div className="field-frame field-search">
          <Search size={15} aria-hidden="true" />
          <Input
            variant="embedded"
            type="search"
            aria-label={placeholder}
            placeholder={placeholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        {!admin && (
          <label>
            <Checkbox labelled checked={only} onChange={(e) => setOnly(e.target.checked)} />
            {en ? 'Granted only' : '仅看已授予'}
          </label>
        )}
        <div className="fr-segmented" role="group" aria-label={en ? 'View' : '权限视图切换'}>
          <Button variant="rimless" embedded aria-pressed={!raw} onClick={() => setRaw(false)}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" />
            </svg>
            {en ? 'Groups' : '分组详情'}
          </Button>
          <Button variant="rimless" embedded aria-pressed={raw} onClick={() => setRaw(true)}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
            </svg>
            {en ? 'Keys' : '原始标识'}
          </Button>
        </div>
      </div>
      <span role="status" className="prm-status">
        {copied && (en ? 'Copied' : '已复制')}
      </span>
      {copied === false && (
        <FormError as="p">{en ? 'Copy failed. Check clipboard access.' : '复制失败，请检查剪贴板权限。'}</FormError>
      )}
      {!(raw ? matches.length : sections.length) ? (
        <div className="prm-empty">
          <Search size={22} />
          <b>{en ? 'No matching permissions' : raw ? '未找到匹配的原始标识' : '未找到匹配的权限'}</b>
          {en ? 'Try another search or clear filters.' : '请尝试更换关键词或关闭筛选条件。'}
        </div>
      ) : raw ? (
        <div className="prm-raw">
          <div>
            {en ? 'Granted permission keys (click to copy)' : '已授予权限原始标识（点击单个可复制）'}
            <span>{en ? matches.length + ' total' : '共 ' + matches.length + ' 项'}</span>
          </div>
          {matches.map((key, i) => {
            const pos = key.toLowerCase().indexOf(query);
            return (
              <Fragment key={key}>
                {i > 0 && ' · '}
                <Button onClick={() => void copy(key)}>
                  {query ? (
                    <>
                      {key.slice(0, pos)}
                      <mark>{key.slice(pos, pos + query.length)}</mark>
                      {key.slice(pos + query.length)}
                    </>
                  ) : (
                    key
                  )}
                </Button>
              </Fragment>
            );
          })}
        </div>
      ) : (
        sections.map(({ group, items, total, count }) => (
          <section className="prm-group" key={group}>
            <h3>
              {groups[group][en ? 1 : 0]}
              <span>
                {count} / {total}
              </span>
            </h3>
            <div>
              {items.map(({ key, desc, granted }) => (
                <Button
                  variant="rimless"
                  embedded
                  key={key}
                  data-granted={granted}
                  title={(en ? 'Copy ' : '点击复制 ') + key}
                  onClick={() => void copy(key)}
                >
                  <i aria-hidden="true">{granted ? <Check size={13} /> : '−'}</i>
                  <span>
                    <code>{key}</code>
                    {!granted && <small>{en ? 'Not granted' : '未授予'}</small>}
                    <span>{desc}</span>
                  </span>
                </Button>
              ))}
            </div>
          </section>
        ))
      )}
    </Dialog>
  );
}
