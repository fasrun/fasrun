// Complete UI Component Specimen Page aligned with Figma Prototype Group A (SF-7 T001, D-1, R-platform-019.S1, TC-UI-001).
import { DatePicker, DateRangePicker, type DateRange } from './DatePicker.js';
import { Select } from './Select.js';
import { NumberInput } from './NumberInput.js';
import { Input } from './Input.js';
import { UserAvatar } from './UserAvatar.js';
import { useState } from 'react';
import { Button, Card, CostDisplay, FasrunThemeProvider, TabBar, TabularNumber } from './components.js';
import { formatDurationChinese } from './formatters.js';
import { EXECUTION_STATUS_CODES, ExecutionStatusBadge, WORK_STATUS_CODES, WorkStatusBadge } from './status.js';
import { FASRUN_DARK_TOKENS, FASRUN_LIGHT_TOKENS, type ResolvedTheme } from './tokens.js';

export interface UiSpecimenPageProps {
  readonly initialTheme?: ResolvedTheme;
}

/** Renders every --fasrun-* token, all 17 work statuses, all 6 execution statuses, and interactive controls for visual & a11y verification. */
export function UiSpecimenPage({ initialTheme = 'light' }: UiSpecimenPageProps) {
  const [theme, setTheme] = useState<ResolvedTheme>(initialTheme);
  const [activeTab, setActiveTab] = useState('statuses');
  const [quantity, setQuantity] = useState<number | null>(null);
  const [day, setDay] = useState('');
  const [period, setPeriod] = useState<DateRange>(['', '']);
  const activeTokens = theme === 'dark' ? FASRUN_DARK_TOKENS : FASRUN_LIGHT_TOKENS;

  return (
    <FasrunThemeProvider theme={theme}>
      <main
        data-testid="ui-specimen-page"
        style={{ maxWidth: '1080px', margin: '0 auto', padding: 'var(--fasrun-space-6)' }}
      >
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 'var(--fasrun-space-6)',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '22px' }}>Fasrun 帆驭 · 组件样张</h1>
            <p style={{ margin: '4px 0 0', color: 'var(--fasrun-color-text-secondary)', fontSize: '13px' }}>
              覆盖浅色 / 深色语义令牌、17 种工作状态徽标、6 种执行状态徽标与核心控件变体
            </p>
          </div>
          <Button
            variant="secondary"
            aria-label="切换主题模式"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          >
            当前主题：{theme === 'light' ? '浅色' : '深色'}
          </Button>
        </header>

        <TabBar
          label="样张分类"
          tabs={[
            {
              key: 'statuses',
              label: '双层状态徽标',
              badgeCount: WORK_STATUS_CODES.length + EXECUTION_STATUS_CODES.length,
            },
            { key: 'controls', label: '控件与排版', badgeCount: 4 },
            { key: 'tokens', label: '设计令牌', badgeCount: Object.keys(activeTokens).length },
          ]}
          activeKey={activeTab}
          onSelect={setActiveTab}
        />

        <div style={{ display: 'grid', gap: 'var(--fasrun-space-4)', marginTop: 'var(--fasrun-space-4)' }}>
          <Card
            title="工作状态徽标（17 种）"
            subtitle="工作级生命周期状态，失败不是工作状态"
            testId="specimen-work-statuses"
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--fasrun-space-2)' }}>
              {WORK_STATUS_CODES.map((code) => (
                <WorkStatusBadge key={code} status={code} showPrimaryAction />
              ))}
            </div>
          </Card>

          <Card
            title="执行状态徽标（6 种）"
            subtitle="单次执行结果状态；已取消绝不提供重试"
            testId="specimen-execution-statuses"
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--fasrun-space-2)' }}>
              {EXECUTION_STATUS_CODES.map((code) => (
                <ExecutionStatusBadge key={code} status={code} showPrimaryAction />
              ))}
            </div>
          </Card>

          <Card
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
          </Card>

          <Card title="输入框" testId="specimen-input">
            <div style={{ maxWidth: 480 }}>
              <Input aria-label="视图名称" placeholder="请输入视图名称" maxLength={32} />
            </div>
          </Card>

          <Card title="数字输入框" testId="specimen-number-input">
            <div style={{ maxWidth: 280 }}>
              <NumberInput aria-label="数量" placeholder="请输入数字" value={quantity} onValueChange={setQuantity} />
            </div>
          </Card>
          <Card title="选择器" testId="specimen-select">
            <Select searchable clearableSearch placeholder="请选择" aria-label="任务优先级">
              {['P1', 'P2', 'P3'].map((priority) => (
                <option key={priority}>{priority}</option>
              ))}
            </Select>
          </Card>
          <Card title="成员头像" testId="specimen-avatars">
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--fasrun-space-4)', flexWrap: 'wrap' }}>
              <UserAvatar name="林夏" size="sidebar" />
              <UserAvatar name="林夏" size="account" />
              <UserAvatar name="林夏" />
              <UserAvatar name="Alex" />
              <UserAvatar name="" />
            </div>
          </Card>
          <Card title="日期选择">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              <DatePicker value={day} onValueChange={setDay} />
              <DateRangePicker value={period} onValueChange={setPeriod} />
            </div>
          </Card>
          <Card title="按钮、等宽数字、耗时与调用方式口径" testId="specimen-controls">
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--fasrun-space-3)' }}>
              <Button variant="primary">主要操作</Button>
              <Button variant="secondary">次要操作</Button>
              <Button variant="ghost">幽灵按钮</Button>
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
          </Card>
        </div>
      </main>
    </FasrunThemeProvider>
  );
}
