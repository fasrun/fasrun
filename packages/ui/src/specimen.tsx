import { SystemBanner } from './components.js';
import { TablePagination, usePagination } from './TablePagination.js';
import { Action } from './Action.js';
import {
  DetailDrawer,
  SectionCard,
  StateView,
  MetricCard,
  StatStrip,
  FormSection,
  SettingRow,
} from './patterns/index.js';
import { Stack, Inline, Grid, Box } from './layout.js';
import { DataTable, FilterBar, StatusBadge, PageShell, PageSkeleton } from './patterns/index.js';
import { DisplaySamples } from './DisplaySamples.js';
import { SpecimenCard } from './SpecimenCard.js';
import { PageHeader, Empty, Descriptions } from './Primitives.js';
import { FasrunConfigProvider, useFasrunConfig } from './ConfigProvider.js';
import { Dropdown } from './Dropdown.js';
import { Space } from './Content.js';
import { Tooltip } from './Tooltip.js';
import { FolderOpen, RotateCcw } from 'lucide-react';
import { controlHeights } from './token-source.js';
import { ActionSamples } from './ActionSamples.js';
import { ControlSamples } from './ControlSamples.js';
import { Badge } from './Badge.js';
import { Guidance } from './Guidance.js';
// Complete UI Component Specimen Page aligned with Figma Prototype Group A (SF-7 T001, D-1, R-platform-019.S1, TC-UI-001).
import { DatePicker, DateRangePicker, type DateRange } from './DatePicker.js';
import { Select } from './Select.js';
import { FieldSamples } from './FieldSamples.js';
import { Loading } from './Loading.js';
import { Input } from './Input.js';
import { Tag, TAG_COLORS } from './Tag.js';
import { AvatarGroup, AvatarIdentity } from './AvatarGroup.js';
import { AVATAR_COLORS, Avatar } from './UserAvatar.js';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { Button, Card, CostDisplay, TabBar, TabularNumber } from './components.js';
import { formatDurationChinese } from './formatters.js';
import { EXECUTION_STATUS_CODES, ExecutionStatusBadge, WORK_STATUS_CODES, WorkStatusBadge } from './status.js';
import { FASRUN_DARK_TOKENS, FASRUN_LIGHT_TOKENS, type ResolvedTheme } from './tokens.js';

// Use rendered card headings so the index follows the examples and public export names.
function SpecimenJump() {
  const container = useRef<HTMLDivElement>(null);
  const [targets, setTargets] = useState<{ label: string; value: string; node: HTMLElement }[]>([]);
  useEffect(() => {
    const page = container.current?.closest('[data-testid="ui-specimen-page"]');
    if (!page) return;
    const entries = Array.from(page.querySelectorAll<HTMLElement>('.ds-sample-heading')).flatMap((node, index) => {
      const title = node.firstChild?.textContent ?? '';
      return Array.from(node.querySelectorAll('code'), (code) => ({
        label: code.textContent + ' · ' + title,
        value: index + '-' + code.textContent,
        node,
      }));
    });
    setTargets(entries.sort((a, b) => a.label.localeCompare(b.label, 'en')));
  }, []);
  return (
    <div ref={container} className="ds-jump">
      <Select
        aria-label="查找组件"
        placeholder="查找组件名称"
        searchable
        value=""
        options={targets}
        onValueChange={(id) => {
          const heading = targets.find((v) => v.value === id)?.node;
          if (!heading) return;
          heading.tabIndex = -1;
          heading.focus({ preventScroll: true });
          heading.scrollIntoView({ block: 'start' });
        }}
      />
    </div>
  );
}

export interface UiSpecimenPageProps {
  readonly embedded?: boolean;
  readonly initialTheme?: ResolvedTheme;
}

/** Renders every --fasrun-* token, all 17 work statuses, all 6 execution statuses, and interactive controls for visual & a11y verification. */
export function UiSpecimenPage({ initialTheme = 'light', embedded = false }: UiSpecimenPageProps) {
  const Container = embedded ? 'section' : 'main';
  const [theme, setTheme] = useState<ResolvedTheme>(initialTheme);
  const [density, setDensity] = useState<'compact' | 'default' | 'comfortable'>('default');
  const [activeTab, setActiveTab] = useState('tokens');

  const [day, setDay] = useState('');
  const [period, setPeriod] = useState<DateRange>(['', '']);
  const activeTokens = theme === 'dark' ? FASRUN_DARK_TOKENS : FASRUN_LIGHT_TOKENS;

  return (
    <FasrunConfigProvider theme={theme} density={density}>
      <Container
        data-testid="ui-specimen-page"
        style={{
          background: 'var(--fasrun-surface-canvas)',
          color: 'var(--fasrun-text-primary)',
          borderRadius: 'var(--fasrun-radius-md)',
          maxWidth: '1080px',
          margin: '0 auto',
          padding: 'var(--fasrun-space-6)',
        }}
      >
        <PageHeader
          title="Fasrun 帆驭 · 组件样张"
          subtitle="覆盖浅色 / 深色语义令牌、17 种工作状态徽标、6 种执行状态徽标与核心控件变体"
          actions={
            <div className="ds-page-tools">
              <Inline gap="1">
                {(['compact', 'default', 'comfortable'] as const).map((value, i) => (
                  <Button
                    key={value}
                    variant={density === value ? 'subtle' : 'rimless'}
                    aria-pressed={density === value}
                    onClick={() => setDensity(value)}
                  >
                    {['紧凑', '标准', '宽松'][i]}
                  </Button>
                ))}
              </Inline>
              <SpecimenJump />
              <Button
                variant="secondary"
                aria-label="切换主题模式"
                aria-labelledby="ds-theme-label ds-theme-toggle"
                id="ds-theme-toggle"
                onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
              >
                <span id="ds-theme-label">当前主题：{theme === 'light' ? '浅色' : '深色'}</span>
              </Button>
            </div>
          }
        />

        <TabBar
          label="样张分类"
          tabs={[
            { key: 'tokens', label: '设计令牌', badgeCount: Object.keys(activeTokens).length },
            {
              key: 'statuses',
              label: '双层状态徽标',
              badgeCount: WORK_STATUS_CODES.length + EXECUTION_STATUS_CODES.length,
            },
            { key: 'controls', label: '控件与排版' },
          ]}
          activeKey={activeTab}
          onSelect={(key) => {
            setActiveTab(key);
            const section = key === 'tokens' ? 'alignment' : key === 'statuses' ? 'work-statuses' : 'input';
            document.querySelector('[data-testid=specimen-' + section + ']')?.scrollIntoView({ block: 'start' });
          }}
        />

        <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)', marginTop: 'var(--fasrun-space-4)' }}>
          <TokenSamples tokens={activeTokens} />
          <PatternSamples />
          <PrimitiveSamples />
          <SpecimenCard names={['Tooltip']} title="文字提示" testId="specimen-tooltip">
            <Space wrap size="m">
              <Tooltip title="查看最近一次成功备份的时间">
                <Button>悬停或聚焦</Button>
              </Tooltip>
              <Tooltip
                placement="bottomLeft"
                trigger="click"
                title="只读访问"
                description="可以查看记录，无法修改配置。"
              >
                <Button>点击查看说明</Button>
              </Tooltip>
              <Tooltip placement="right" title="请先完成版本验收">
                <Button disabled>放行版本</Button>
              </Tooltip>
              <Tooltip
                title="历史记录"
                description={Array.from({ length: 30 }, (_, i) => (
                  <span key={i}>
                    第 {i + 1} 次巡检 · 备份与恢复检查通过
                    <br />
                  </span>
                ))}
              >
                <Button>长内容滚动</Button>
              </Tooltip>
            </Space>
          </SpecimenCard>
          <SpecimenCard
            names={['WorkStatusBadge']}
            title="工作状态徽标（17 种）"
            subtitle="工作级生命周期状态，失败不是工作状态"
            testId="specimen-work-statuses"
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--fasrun-space-2)' }}>
              {WORK_STATUS_CODES.map((code) => (
                <WorkStatusBadge key={code} status={code} showPrimaryAction />
              ))}
            </div>
          </SpecimenCard>

          <SpecimenCard
            names={['ExecutionStatusBadge']}
            title="执行状态徽标（6 种）"
            subtitle="单次执行结果状态；已取消绝不提供重试"
            testId="specimen-execution-statuses"
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--fasrun-space-2)' }}>
              {EXECUTION_STATUS_CODES.map((code) => (
                <ExecutionStatusBadge key={code} status={code} showPrimaryAction />
              ))}
            </div>
          </SpecimenCard>

          <SpecimenCard
            names={['WorkStatusBadge', 'ExecutionStatusBadge']}
            title="四类关键异常与等待状态对照"
            subtitle="失败、已取消、等待输入、需人处理各自使用独立图标、语义色与主操作"
            testId="specimen-four-key-states"
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--fasrun-space-3)' }}>
              <ExecutionStatusBadge status="failed" showPrimaryAction />
              <ExecutionStatusBadge status="cancelled" showPrimaryAction />
              <WorkStatusBadge status="waiting_input" showPrimaryAction />
              <WorkStatusBadge status="needs_human" showPrimaryAction />
            </div>
          </SpecimenCard>

          <SpecimenCard names={['Loading']} title="加载" testId="specimen-loading">
            <div style={{ display: 'grid', gap: 32 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 48 }}>
                <Loading />
                <Loading size={32} />
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 48 }}>
                {([16, 32, 48] as const).map((size) => (
                  <Loading key={size} direction="vertical" size={size} />
                ))}
              </div>
            </div>
          </SpecimenCard>
          <FieldSamples />
          <SpecimenCard names={['Select']} title="选择器" testId="specimen-select">
            <Select searchable clearableSearch placeholder="请选择" aria-label="任务优先级">
              {['P1', 'P2', 'P3'].map((priority) => (
                <option key={priority}>{priority}</option>
              ))}
            </Select>
          </SpecimenCard>
          <SpecimenCard names={['Badge']} title="徽标" testId="specimen-badges">
            <div style={{ display: 'grid', gap: 16 }}>
              {(['default', 'large'] as const).map((size) => (
                <div key={size} style={row}>
                  {(['red', 'blue', 'gray'] as const).map((color) => (
                    <span key={color} style={{ ...row, gap: 8 }}>
                      {[2, 99, 10000].map((count) => (
                        <Badge key={count} size={size} count={count} color={color} />
                      ))}
                    </span>
                  ))}
                  <Badge size={size} color="gray" count={2} selected />
                </div>
              ))}
            </div>
          </SpecimenCard>
          <DisplaySamples />
          <ControlSamples />
          <ActionSamples />
          <GuideSamples />
          <TagSamples />
          <AvatarSamples />
          <SpecimenCard names={['DatePicker', 'DateRangePicker']} title="日期选择">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              <DatePicker value={day} onValueChange={setDay} />
              <DateRangePicker value={period} onValueChange={setPeriod} />
            </div>
          </SpecimenCard>
          <SpecimenCard
            names={['Button', 'TabularNumber', 'CostDisplay']}
            title="按钮、等宽数字、耗时与调用方式口径"
            testId="specimen-controls"
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--fasrun-space-3)' }}>
              <Button variant="primary">主要操作</Button>
              <Button variant="secondary">次要操作</Button>
              <Button variant="ghost">添加项目属性到项目</Button>
              <Button variant="danger">危险操作</Button>
              <span>
                耗时：
                <TabularNumber value={formatDurationChinese(1_110_000)} />
              </span>
              <span>
                团队 API：
                <CostDisplay callMode="team_api" costCents={425} />
              </span>
              <span>
                个人订阅：
                <CostDisplay callMode="personal_subscription" costCents={999} />
              </span>
            </div>
          </SpecimenCard>
        </div>
      </Container>
    </FasrunConfigProvider>
  );
}

const semanticColors = [
  ['primary', '品牌'],
  ['success', '成功'],
  ['warning', '警告'],
  ['danger', '危险'],
  ['info', '信息'],
  ['discovery', '探索 / AI'],
] as const;

function AlignmentRow({ size }: { size: 'md' | 'lg' }) {
  const [date, setDate] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  return (
    <div className="ds-row" data-fasrun-control-size={size}>
      <strong>
        {size} · {controlHeights[size]}px
      </strong>
      <Input
        aria-label={size + ' 工作编号'}
        placeholder="工作编号"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <Select className="ds-row-field" aria-label={size + ' 工作状态'} value={status} onValueChange={setStatus}>
        <option value="all">全部状态</option>
        <option value="open">进行中</option>
        <option value="closed">已完成</option>
      </Select>
      <DatePicker
        className="ds-row-field"
        aria-label={size + ' 日期'}
        placeholder="选择日期"
        value={date}
        onValueChange={setDate}
      />
      <Button
        variant="primary"
        size={size}
        onClick={() => {
          setDate('');
          setQuery('');
          setStatus('all');
        }}
      >
        重置
      </Button>
    </div>
  );
}
function TokenSamples({ tokens }: { tokens: Readonly<Record<string, string>> }) {
  return (
    <>
      <SpecimenCard
        names={['Input', 'Select', 'DatePicker', 'Button']}
        title="同行控件对齐验证区"
        testId="specimen-alignment"
      >
        <AlignmentRow size="md" />
        <AlignmentRow size="lg" />
      </SpecimenCard>
      <Card
        title="品牌与语义色板对照"
        subtitle="品牌基础色阶固定，语义色随亮暗主题切换。信息色独立于品牌色。"
        testId="specimen-palette"
      >
        <div className="ds-ramp">
          {[50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => (
            <div key={n}>
              <i style={{ '--fr-sample-swatch': 'var(--fasrun-primitive-brand-' + n + ')' } as CSSProperties} />
              {n}
              <small>{tokens['--fasrun-primitive-brand-' + n]}</small>
            </div>
          ))}
        </div>
        <div className="ds-ramp">
          {Object.entries({
            'bg-canvas': '画布',
            'bg-surface': '表面',
            'bg-raised': '抬升',
            'bg-sunken': '下沉',
            'border-subtle': '弱描边',
            'border-default': '控件框',
            'border-strong': '强描边',
            'color-text-primary': '主文本',
            'color-text-secondary': '次文本',
            'color-text-muted': '辅助文本',
          }).map(([key, label]) => (
            <div key={key}>
              <i style={{ '--fr-sample-swatch': 'var(--fasrun-' + key + ')' } as CSSProperties} />
              {label}
              <small>{tokens['--fasrun-' + key]}</small>
            </div>
          ))}
        </div>
        <div className="ds-tones">
          {semanticColors.map(([name, label]) => (
            <div key={name}>
              <strong style={{ '--fr-sample-ink': 'var(--fasrun-color-' + name + '-text)' } as CSSProperties}>
                {label}
              </strong>
              <div className="ds-chips">
                {Object.entries({
                  '': '默认',
                  '-hover': '悬浮',
                  '-active': '按下',
                  '-bg': '弱背景',
                  '-bg-hover': '弱悬浮',
                  '-border': '描边',
                  '-text': '文本',
                }).map(([suffix, role]) => {
                  const token = '--fasrun-color-' + name + suffix;
                  return (
                    <div key={suffix} title={token}>
                      <i style={{ '--fr-sample-swatch': 'var(' + token + ')' } as CSSProperties} />
                      {role}
                      <small>{tokens[token]}</small>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Z-Index / 圆角 / 阴影标尺" testId="specimen-scales">
        <div className="ds-scale">
          {['sticky', 'drawer', 'modal', 'dropdown', 'popconfirm', 'toast'].map((name) => (
            <span key={name}>
              {name} · {tokens['--fasrun-z-' + name]}
            </span>
          ))}
        </div>
        <div className="ds-scale">
          {['', '-xs', '-sm', '-md', '-lg', '-full'].map((key) => (
            <span key={key} style={{ '--fr-sample-radius': 'var(--fasrun-radius' + key + ')' } as CSSProperties}>
              {key.slice(1) || '默认'} · {tokens['--fasrun-radius' + key]}
            </span>
          ))}
        </div>
        <div className="ds-scale">
          {['xs', 'sm', 'md', 'lg', 'overflow'].map((key) => (
            <span key={key} style={{ '--fr-sample-shadow': 'var(--fasrun-shadow-' + key + ')' } as CSSProperties}>
              shadow-{key}
            </span>
          ))}
        </div>
      </Card>
    </>
  );
}
const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 } as const;
function TagSamples() {
  const [removed, setRemoved] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  return (
    <SpecimenCard names={['Tag']} title="标签" testId="specimen-tags">
      <div style={{ display: 'grid', gap: 16 }}>
        {(['light', 'dark'] as const).map((appearance) => (
          <div key={appearance} style={row}>
            {TAG_COLORS.map((color) => (
              <Tag key={color} color={color} appearance={appearance}>
                Tag
              </Tag>
            ))}
          </div>
        ))}
        <div style={row}>
          {(['blue', 'yellow', 'green', 'gray', 'red', 'orange', 'purple'] as const).map((color, i) => (
            <Tag key={color} variant="system" color={color}>
              {['To do', 'In progress', 'Done', 'System', 'Error', 'Tag', 'Tag'][i]!}
            </Tag>
          ))}
        </div>
        <div style={row}>
          <Tag variant="system" color="green" expanded={expanded} onClick={() => setExpanded(!expanded)}>
            Done
          </Tag>
          <Tag variant="system" disabled onClick={() => setExpanded(false)}>
            To do
          </Tag>
          {expanded && <small>已完成</small>}
        </div>
        <div style={row}>
          <Tag variant="selector">只读标签</Tag>
          <Tag variant="selector" avatar={{ name: 'W' }} disabled>
            已禁用
          </Tag>
          {['Option', '仓库', 'Wendy', '已失效']
            .filter((name) => !removed.includes(name))
            .map((name) => (
              <Tag
                key={name}
                variant="selector"
                invalid={name === '已失效'}
                {...(name === 'Wendy' ? { avatar: { name } } : {})}
                icon={
                  name === '仓库' ? (
                    <span
                      style={{
                        background: 'var(--fasrun-color-primary)',
                        color: 'var(--fasrun-color-text-inverse)',
                        fontSize: 'var(--fasrun-font-size-xs)',
                        borderRadius: 'var(--fasrun-radius)',
                      }}
                    >
                      &lt;&gt;
                    </span>
                  ) : null
                }
                onRemove={() => setRemoved([...removed, name])}
              >
                {name}
              </Tag>
            ))}
          {removed.length > 0 && (
            <Button variant="ghost" onClick={() => setRemoved([])}>
              恢复标签
            </Button>
          )}
        </div>
      </div>
    </SpecimenCard>
  );
}
function AvatarSamples() {
  const people = Object.keys(AVATAR_COLORS).map((key) => ({
    memberId: key,
    name: key[0]!.toUpperCase(),
    color: key as keyof typeof AVATAR_COLORS,
  }));
  const [count, setCount] = useState(5);
  const members = people.slice(0, count).map((m, i) => ({
    ...m,
    name: ['林夏', '唐棠', '林晨', '小紫', '小黄', '江波', '余红', '吴真', '米娅'][i] ?? m.name,
  }));
  return (
    <SpecimenCard
      names={['Avatar.Member', 'Avatar', 'Avatar.Group', 'AvatarGroup', 'AvatarIdentity']}
      title="成员头像"
      testId="specimen-avatars"
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <div style={row}>
          {people.map((m) => (
            <Avatar.Member key={m.memberId} {...m} />
          ))}
          <Avatar.Member name="" />
          <AvatarIdentity name="林夏" label="团队负责人" />
        </div>
        <div style={row}>
          {(['option', 'compact', 'sidebar', 'member', 'large'] as const).map((size) => (
            <div key={size} style={{ display: 'grid', gap: 10, justifyItems: 'center' }}>
              <Avatar.Member size={size} name="" placeholder />
              <Avatar.Member name="简繁" color="blue" size={size} />
              <Avatar.Member name="WW" color="blue" size={size} />
            </div>
          ))}
        </div>
        <div style={{ ...row, gap: 40 }}>
          <Avatar.Group>
            <Avatar content="小蓝" color="blue" />
            <Avatar content="小红" color="orange" />
            <Avatar content="小绿" color="magenta" />
            <Avatar content="小紫" color="blue" />
            <Avatar content="小黄" color="cyan" />
          </Avatar.Group>
          <AvatarGroup members={members} {...(count < people.length ? { onAdd: () => setCount(count + 1) } : {})} />
        </div>
      </div>
    </SpecimenCard>
  );
}

const hints = ['选择一个团队，查看该团队的工作。', '切换列表和网格视图。', '保存筛选条件，下次可直接使用。'];
function GuideSamples() {
  const [step, move] = useState(2);
  const [closed, setClosed] = useState<string[]>([]);
  return (
    <SpecimenCard names={['Guidance']} title="功能引导" testId="specimen-guidance">
      <div style={{ ...row, alignItems: 'flex-start', gap: 28, padding: 10 }}>
        {(['top', 'bottom', 'left', 'right'] as const).map((arrow) => {
          const close = () => setClosed([...closed, arrow]);
          if (closed.includes(arrow))
            return (
              <Button
                key={arrow}
                onClick={() => {
                  move(2);
                  setClosed(closed.filter((a) => a !== arrow));
                }}
              >
                重新查看引导
              </Button>
            );
          const progress = { current: step, total: hints.length };
          if (arrow === 'top')
            return (
              <Guidance
                key={arrow}
                title="保存视图"
                onClose={close}
                primary={{ label: '确认', onClick: close }}
                secondary={{ label: '取消', onClick: close }}
              >
                将当前筛选条件保存为视图。
              </Guidance>
            );
          if (arrow === 'bottom')
            return (
              <Guidance
                key={arrow}
                title="浏览工作"
                arrow={arrow}
                onClose={close}
                progress={progress}
                secondary={{ label: '上一步', disabled: step === 1, onClick: () => move(step - 1) }}
                primary={{
                  label: step === hints.length ? '完成' : '下一步',
                  onClick: () => (step === hints.length ? close() : move(step + 1)),
                }}
              >
                {hints[step - 1]}
              </Guidance>
            );
          return (
            <Guidance
              key={arrow}
              title="团队筛选"
              arrow={arrow}
              onClose={close}
              {...(arrow === 'right' ? { progress } : {})}
            >
              {hints[0]}
            </Guidance>
          );
        })}
      </div>
    </SpecimenCard>
  );
}

function PrimitiveSamples() {
  const { theme, timeZone, locale, density } = useFasrunConfig();
  const [selected, select] = useState(false);
  return (
    <SpecimenCard
      names={['ConfigProvider', 'Dropdown', 'Empty', 'Descriptions']}
      testId="specimen-primitives"
      title="基础组件"
      actions={
        <Dropdown
          items={[
            { key: 'load', icon: <FolderOpen size={16} />, label: '显示配置', onSelect: () => select(true) },
            { type: 'divider' },
            { key: 'reset', label: '清空示例', danger: true, disabled: !selected, onSelect: () => select(false) },
          ]}
        >
          更多操作
        </Dropdown>
      }
    >
      {selected ? (
        <Descriptions
          bordered
          items={[
            { label: '主题', value: theme },
            { label: '界面密度', value: density },
            { label: '语言', value: locale },
            { label: '时区', value: timeZone, copyable: true },
          ]}
        />
      ) : (
        <Empty
          compact
          title="尚未展示配置"
          icon={<RotateCcw size={18} />}
          description="读取当前样张的主题、密度、语言与时区。"
          action={
            <Tooltip content="切换主题后配置值会同步更新">
              <Button onClick={() => select(true)}>显示配置</Button>
            </Tooltip>
          }
        />
      )}
    </SpecimenCard>
  );
}

function PatternSamples() {
  const pagination = usePagination();
  const [exampleTab, setExampleTab] = useState('summary');
  const [detail, openDetail] = useState(false);
  const [query, search] = useState('');
  const rows = [
    { name: '发布检查', count: 12, done: true },
    { name: '回归验证', count: 4, done: false },
  ];
  return (
    <SpecimenCard
      title="语义布局原语 & 复合业务模式"
      names={[
        'Stack',
        'Inline',
        'Grid',
        'Box',
        'DataTable',
        'FilterBar',
        'PageShell',
        'StatusBadge',
        'PageSkeleton',
        'TablePagination',
        'SystemBanner',
        'PageHeader',
        'DetailDrawer',
        'MetricCard',
        'StatStrip',
        'SectionCard',
        'StateView',
        'FormSection',
        'SettingRow',
        'Action.Group',
      ]}
    >
      <PageHeader
        title="发布记录"
        density="compact"
        subtitle="查看近期版本与审批进度"
        meta="最近 30 天"
        actions={<Button onClick={() => openDetail(true)}>查看详情</Button>}
        tabs={
          <TabBar
            variant="page"
            label="发布记录"
            tabs={[
              { key: 'summary', label: '概览' },
              { key: 'changes', label: '变更' },
            ]}
            activeKey={exampleTab}
            onSelect={setExampleTab}
          />
        }
      />
      {(['drawer', 'dialog', 'pill'] as const).map((variant) => (
        <TabBar
          key={variant}
          label={variant}
          variant={variant}
          orientation={variant === 'drawer' ? 'vertical' : 'horizontal'}
          tabs={[
            { key: variant + '-summary', label: <strong>概览</strong> },
            { key: variant + '-changes', label: '变更', badgeCount: 2 },
            { key: variant + '-disabled', label: '停用', disabled: true },
          ]}
          activeKey={variant + '-' + exampleTab}
          onSelect={(key) => setExampleTab(key.slice(variant.length + 1))}
        />
      ))}
      <SystemBanner title="维护提醒">维护期间已提交的任务将继续排队。</SystemBanner>
      <TablePagination total={86} {...pagination} />
      <Box radius="card" border surface="canvas">
        <PageShell
          title="自动化任务"
          subtitle="按名称查找任务，点击运行次数排序"
          badge={<StatusBadge tone="info">示例</StatusBadge>}
          toolbar={
            <FilterBar
              searchValue={query}
              onSearchChange={search}
              activeFilters={query ? [query] : []}
              onClearFilters={() => search('')}
            />
          }
        >
          <Stack gap="4">
            <SectionCard
              title="执行概览"
              subtitle="最近 7 天"
              actions={<Button onClick={() => openDetail(true)}>查看详情</Button>}
            >
              <StatStrip>
                <MetricCard label="执行次数" value={16} delta="+4" deltaTone="success" />
                <MetricCard label="待确认" value={0} hint="无待处理任务" />
              </StatStrip>
            </SectionCard>
            <DetailDrawer
              open={detail}
              title="执行详情"
              onClose={() => openDetail(false)}
              badges={<StatusBadge tone="success">完成</StatusBadge>}
              footer={<Button onClick={() => openDetail(false)}>关闭</Button>}
            >
              <StateView variant="empty" title="暂无失败记录" />
            </DetailDrawer>
            <DataTable
              rowActions={(row) => (
                <Action.Group>
                  <Action onClick={() => search(row.name)}>只看此任务</Action>
                  <Action onClick={() => search('')}>显示全部</Action>
                </Action.Group>
              )}
              rows={rows.filter((row) => row.name.includes(query))}
              selectable
              rowKey="name"
              columns={[
                { key: 'name', title: '任务名称' },
                { key: 'count', title: '运行次数', numeric: true, sortable: true },
                {
                  key: 'done',
                  title: '状态',
                  render: (r) => (
                    <StatusBadge dot tone={r.done ? 'success' : 'warning'}>
                      {r.done ? '已完成' : '待确认'}
                    </StatusBadge>
                  ),
                },
              ]}
            />
            <FormSection title="明钴蓝 · 标签色板" description="11 色系，浅底与实心对照">
              <SettingRow title="任务标签" description="文字、背景与图标填色分别定义">
                <Inline gap="2" wrap>
                  {TAG_COLORS.map((c) => (
                    <Inline key={c} gap="1">
                      <Tag color={c}>{c}</Tag>
                      <Tag color={c} appearance="dark">
                        {c}
                      </Tag>
                    </Inline>
                  ))}
                </Inline>
              </SettingRow>
              <SettingRow title="语义字样" description="标题、说明与指标">
                <Stack gap="2">
                  {['page-title', 'section-title', 'card-title', 'body', 'body-sm', 'label', 'caption', 'metric'].map(
                    (role) => (
                      <span
                        key={role}
                        className="ds-type"
                        style={{ '--fr-sample-type': 'var(--fasrun-type-' + role + ')' } as CSSProperties}
                      >
                        {role} · 迭代任务 123
                      </span>
                    ),
                  )}
                </Stack>
              </SettingRow>
              <SettingRow title="筛选任务" description="即时更新上方表格">
                <Input.Search aria-label="筛选任务" value={query} onChange={(e) => search(e.currentTarget.value)} />
              </SettingRow>
            </FormSection>
            <Grid minItemWidth={160} gap="3">
              {(['table', 'cards', 'detail', 'form'] as const).map((v) => (
                <Box key={v} padding="2" border radius="card">
                  <PageSkeleton variant={v} rows={2} />
                </Box>
              ))}
            </Grid>
          </Stack>
        </PageShell>
      </Box>
    </SpecimenCard>
  );
}
