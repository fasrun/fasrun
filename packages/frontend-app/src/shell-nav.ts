import { createElement } from 'react';
import type { NavItemExtension } from '@fasrun/frontend-plugin-api';
import {
  ShellIcon,
  House,
  List,
  Inbox,
  FileText,
  BookOpen,
  GitBranch,
  Server,
  ChartNoAxesCombined,
  Wallet,
  Activity,
  Workflow,
  Network,
  Boxes,
  Users,
  Package,
  Layers,
  ShieldCheck,
  Plug,
  Radio,
  GitMerge,
  CreditCard,
  ChartPie,
  ScrollText,
  Building2,
  Settings,
  DatabaseBackup,
  History,
  Cloud,
  PanelLeft,
} from '@fasrun/ui';

const icons = {
  House,
  List,
  Inbox,
  FileText,
  BookOpen,
  GitBranch,
  Server,
  ChartNoAxesCombined,
  Wallet,
  Activity,
  Workflow,
  Network,
  Boxes,
  Users,
  Package,
  Layers,
  ShieldCheck,
  Plug,
  Radio,
  GitMerge,
  CreditCard,
  ChartPie,
  ScrollText,
  Building2,
  Settings,
  DatabaseBackup,
  History,
  Cloud,
  PanelLeft,
};
function shellIcon(name: Parameters<typeof ShellIcon>[0]['name']) {
  return function NavIcon(props: { size?: number; strokeWidth?: number }) {
    return createElement(ShellIcon, { name, ...props });
  };
}
const items: readonly [string, string, keyof typeof icons | ReturnType<typeof shellIcon>][] = [
  ['/', '工作', shellIcon('home')],
  ['/works', '工作', shellIcon('list')],
  ['/todos', '工作', shellIcon('inbox')],
  ['/specs', '库', shellIcon('fileText')],
  ['/knowledge', '库', shellIcon('book')],
  ['/repos', '库', shellIcon('gitBranch')],
  ['/machines', '库', shellIcon('server')],
  ['/insights/analytics', '洞察', shellIcon('barChart')],
  ['/insights/costs', '洞察', shellIcon('coin')],
  ['/insights/activity', '洞察', shellIcon('activity')],
  ['/admin/organization', '组织管理', 'Settings'],
  ['/admin/roles', '组织管理', shellIcon('users')],
  ['/admin/timezone', '组织管理', 'Settings'],
  ['/admin/teams', '组织管理', shellIcon('users')],
  ['/admin/info', '团队配置', 'Settings'],
  ['/admin/permissions', '团队配置', shellIcon('shieldCheck')],
  ['/admin/members', '账号和成员', shellIcon('users')],
  ['/admin/accounts', '账号和成员', shellIcon('users')],
  ['/admin/member-security', '账号和成员', shellIcon('shieldCheck')],
  ['/admin/user-groups', '账号与成员', shellIcon('users')],
  ['/admin/security-policies', '自动化管理', shellIcon('shieldCheck')],
  ['/admin/integrations', '系统扩展', 'Plug'],
  ['/admin/credentials', '系统扩展', shellIcon('shieldCheck')],
  ['/admin/open-access', '系统扩展', 'Network'],
  ['/admin/plugins', '系统扩展', 'Package'],
  ['/admin/execution-governance', '执行管理', shellIcon('grid')],
  ['/admin/env-templates', '执行管理', shellIcon('terminal')],
  ['/admin/execution-policy', '执行管理', shellIcon('grid')],
  ['/admin/workflows', '执行管理', shellIcon('grid')],
  ['/admin/proactive-governance', '主动管理', shellIcon('inbox')],
  ['/admin/proactive', '主动管理', shellIcon('inbox')],
  ['/admin/budgets', '预算管理', shellIcon('coin')],
  ['/admin/merge-rules', '自动化管理', shellIcon('gitMerge')],
  ['/admin/variables', '系统安全', 'Settings'],
  ['/admin/notifications', '系统安全', 'Settings'],
  ['/admin/ai-employees', '系统安全', 'Settings'],
  ['/admin/config-migration', '系统安全', 'Settings'],
  ['/admin/audit', '系统安全', shellIcon('activity')],
  ['/admin/watermark', '系统安全', shellIcon('shieldCheck')],
  ['/admin/mail', '系统设置', 'Settings'],
  ['/admin/sms', '系统设置', 'Settings'],
  ['/admin/platform/orgs', '平台设置', 'Building2'],
  ['/admin/platform/settings', '平台设置', 'Settings'],
  ['/admin/platform/telemetry', '平台设置', 'Cloud'],
  ['/admin/platform/releases', '平台设置', 'History'],
  ['/admin/platform/backups', '平台设置', 'DatabaseBackup'],
  ['/admin/platform/audit', '平台设置', shellIcon('activity')],
];
const shellLabels: Readonly<Record<string, string>> = {
  '/': '概览',
  '/works': '工作',
  '/todos': '收件箱',
  '/specs': '规格',
  '/admin/members': '组织成员管理',
  '/admin/budgets': '预算策略',
  '/admin/env-templates': '环境模板',
  '/admin/platform/settings': '平台基础设置',
  '/admin/execution-governance': '执行策略',
  '/admin/execution-policy': '执行策略',
  '/admin/integrations': '系统集成',
  '/admin/proactive-governance': '主动工作',
  '/admin/proactive': '主动工作',
  '/admin/merge-rules': '自动合并规则',
  '/admin/platform/orgs': '组织与租户管理',
  '/admin/platform/telemetry': '遥测',
  '/admin/platform/releases': '版本与升级放行',
  '/admin/platform/backups': '备份与恢复演练',
  '/admin/platform/audit': '平台审计日志',
  '/admin/audit': '审计日志',
};
// Personal sidebar entries stand alone. Keep the shorter tab labels under 库 and 洞察.
const sidebarLabels: Readonly<Record<string, string>> = {
  '/': '仪表盘',
  '/works': '工作管理',
  '/specs': '规格管理',
  '/repos': '代码仓库',
  '/insights/analytics': '组织效能',
  '/insights/costs': '成本管理',
  '/insights/activity': '活动日志',
};
const metadata = new Map(items.map(([path, group, icon], order) => [path, { group, icon, order }]));
const anchors: Record<string, string> = { 库: 'library', 洞察: 'insights', 平台设置: 'platform' };
/** Presentation only. Call after registry permission filtering. */
export function groupShellNav(visible: readonly NavItemExtension[], team = false) {
  const teamLabels: Record<string, string> = {
    '/admin/workflows': '团队工作流中心',
    '/admin/variables': '团队变量覆写',
    '/admin/notifications': '团队通知值班路由',
    '/admin/ai-employees': '团队 AI 助手知识绑定',
    '/admin/audit': '团队审计日志',
    '/admin/security-policies': '安全边界',
    '/admin/merge-rules': '风险分级合并',
    '/admin/members': '成员管理',
  };
  const teamGroups: Record<string, string> = {
    '/admin/info': '团队配置',
    '/admin/permissions': '团队配置',
    '/admin/members': '账号与成员',
    '/admin/user-groups': '账号与成员',
  };
  const sorted = visible
    .filter(
      (i) => !i.hiddenInSidebar && !['/search', '/notifications', '/settings', '/about', '/specimen'].includes(i.path),
    )
    .map((item) => {
      const spec = metadata.get(item.path);
      const group =
        spec?.group ??
        (item.group === 'platform'
          ? '平台设置'
          : item.semanticGroup && item.semanticGroup !== '平台设置'
            ? item.semanticGroup
            : '扩展');
      const key = item.icon ?? spec?.icon ?? 'PanelLeft';
      const Icon =
        typeof key === 'function' ? key : Object.hasOwn(icons, key) ? icons[key as keyof typeof icons] : PanelLeft;
      const label = (team ? teamLabels[item.path] : undefined) ?? shellLabels[item.path] ?? item.label;
      return {
        item,
        group: team ? (teamGroups[item.path] ?? group) : group,
        Icon,
        label,
        sidebarLabel: sidebarLabels[item.path] ?? label,
        order: spec?.order ?? items.length + (item.order ?? 100),
      };
    })
    .sort((a, b) => a.order - b.order);
  return [...new Set(sorted.map((it) => it.group))].map((group) => ({
    group,
    testId: anchors[group] ? 'sidebar-' + anchors[group] + '-nav' : undefined,
    links: sorted.filter((i) => i.group === group),
  }));
}
