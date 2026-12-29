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
  ['/admin/dispatch', '运行', shellIcon('grid')],
  ['/admin/traces', '运行', shellIcon('traces')],
  ['/admin/nodes', '运行', shellIcon('server')],
  ['/admin/members', '组织', shellIcon('users')],
  ['/admin/plugins', '治理', shellIcon('box')],
  ['/admin/env-templates', '治理', shellIcon('terminal')],
  ['/admin/security-policies', '治理', shellIcon('shieldCheck')],
  ['/admin/integrations', '治理', 'Plug'],
  ['/admin/open-access', '治理', 'Network'],
  ['/admin/proactive', '治理', shellIcon('inbox')],
  ['/admin/merge-rules', '治理', shellIcon('gitMerge')],
  ['/admin/budgets', '治理', shellIcon('coin')],
  ['/admin/usage-insights', '治理', shellIcon('barChart')],
  ['/admin/audit', '治理', shellIcon('activity')],
  ['/admin/platform/orgs', '平台设置', 'Building2'],
  ['/admin/platform/settings', '平台设置', 'Settings'],
  ['/admin/platform/telemetry', '平台设置', 'Cloud'],
  ['/admin/platform/releases', '平台设置', 'History'],
  ['/admin/platform/backups', '平台设置', 'DatabaseBackup'],
];
const shellLabels: Readonly<Record<string, string>> = {
  '/': '概览',
  '/works': '工作',
  '/todos': '收件箱',
  '/specs': '规格',
  '/admin/budgets': '成本与度量',
  '/admin/traces': '可观测：执行链路',
  '/admin/audit': '审计',
};
// Personal sidebar entries stand alone. Keep the shorter tab labels under 库 and 洞察.
const sidebarLabels: Readonly<Record<string, string>> = {
  '/': '仪表盘',
  '/works': '工作管理',
  '/specs': '规格管理',
  '/repos': '代码仓库',
  '/insights/analytics': '绩效分析',
  '/insights/costs': '成本管理',
  '/insights/activity': '活动日志',
};
const metadata = new Map(items.map(([path, group, icon], order) => [path, { group, icon, order }]));
const anchors: Record<string, string> = { 库: 'library', 洞察: 'insights', 平台设置: 'platform' };
/** Presentation only. Call after registry permission filtering. */
export function groupShellNav(visible: readonly NavItemExtension[]) {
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
      const label = shellLabels[item.path] ?? item.label;
      return {
        item,
        group,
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
