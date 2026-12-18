import type { NavItemExtension } from '@fasrun/frontend-plugin-api';
import {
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
const items: readonly [string, string, keyof typeof icons][] = [
  ['/', '工作', 'House'],
  ['/works', '工作', 'List'],
  ['/todos', '工作', 'Inbox'],
  ['/specs', '库', 'FileText'],
  ['/knowledge', '库', 'BookOpen'],
  ['/repos', '库', 'GitBranch'],
  ['/machines', '库', 'Server'],
  ['/insights/analytics', '洞察', 'ChartNoAxesCombined'],
  ['/insights/costs', '洞察', 'Wallet'],
  ['/insights/activity', '洞察', 'Activity'],
  ['/admin/dispatch', '运行', 'Workflow'],
  ['/admin/traces', '运行', 'Network'],
  ['/admin/nodes', '运行', 'Boxes'],
  ['/admin/members', '组织', 'Users'],
  ['/admin/plugins', '治理', 'Package'],
  ['/admin/env-templates', '治理', 'Layers'],
  ['/admin/security-policies', '治理', 'ShieldCheck'],
  ['/admin/integrations', '治理', 'Plug'],
  ['/admin/proactive', '治理', 'Radio'],
  ['/admin/merge-rules', '治理', 'GitMerge'],
  ['/admin/budgets', '治理', 'CreditCard'],
  ['/admin/usage-insights', '治理', 'ChartPie'],
  ['/admin/audit', '治理', 'ScrollText'],
  ['/admin/platform/orgs', '平台设置', 'Building2'],
  ['/admin/platform/settings', '平台设置', 'Settings'],
  ['/admin/platform/telemetry', '平台设置', 'Cloud'],
  ['/admin/platform/releases', '平台设置', 'History'],
  ['/admin/platform/backups', '平台设置', 'DatabaseBackup'],
];
const shellLabels: Readonly<Record<string, string>> = {
  '/specs': '规格',
  '/admin/budgets': '成本与度量',
  '/admin/traces': '可观测：执行链路',
  '/admin/audit': '审计',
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
      const Icon = Object.hasOwn(icons, key) ? icons[key as keyof typeof icons] : PanelLeft;
      const label = shellLabels[item.path] ?? item.label;
      return { item, group, Icon, label, order: spec?.order ?? items.length + (item.order ?? 100) };
    })
    .sort((a, b) => a.order - b.order);
  return [...new Set(sorted.map((it) => it.group))].map((group) => ({
    group,
    testId: anchors[group] ? 'sidebar-' + anchors[group] + '-nav' : undefined,
    links: sorted.filter((i) => i.group === group),
  }));
}
