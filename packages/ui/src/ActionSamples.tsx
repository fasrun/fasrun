import { useState } from 'react';
import { Pencil, ChevronDown, Trash2 } from 'lucide-react';
import { Button, Card, ConfirmDialog, Modal } from './components.js';
import { Filter, type FilterGroup, type FilterField } from './Filter.js';
import { Input } from './Input.js';
import { FormLabel } from './FormLabel.js';
import { Link } from './Link.js';
import { Popconfirm } from './Popconfirm.js';
import { DatePicker, DateRangePicker, type DateRange } from './DatePicker.js';

const line = { display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' } as const;
const fields: FilterField[] = [
  { key: 'name', label: '工作名称', type: 'text' },
  { key: 'count', label: '回归次数', type: 'number' },
  {
    key: 'owner',
    label: '负责人',
    type: 'members',
    options: [
      { value: 'A', label: 'Alex' },
      { value: 'B', label: 'Blair' },
    ],
  },
  { key: 'time', label: '交付日期', type: 'date' },
  { key: 'duration', label: '处理时长', type: 'duration' },
  { key: 'tags', label: '标签', type: 'tags' },
  {
    key: 'status',
    label: '状态',
    type: 'options',
    options: [
      { value: 'todo', label: '待处理' },
      { value: 'doing', label: '进行中' },
      { value: 'done', label: '已完成' },
    ],
  },
];
function CalendarSamples() {
  const [dates, set] = useState<Record<string, string>>({
    date: '2023-04-03',
    month: '2023-04',
    week: '2023-W14',
    year: '2023',
  });
  const [range, change] = useState<DateRange>(['2023-03-20', '2023-04-03']);
  return (
    <Card title="日期选择器">
      <div style={line}>
        {(['date', 'week', 'month', 'year', 'minute', 'second'] as const).map((key, i) => (
          <div key={key}>
            <FormLabel htmlFor={'sample-' + key} required={i === 0}>
              {['日期', '周', '月份', '年份', '日期与时间', '精确到秒'][i]}
            </FormLabel>
            <DatePicker
              id={'sample-' + key}
              required={i === 0}
              mode={key === 'minute' || key === 'second' ? 'date' : key}
              showTime={key === 'minute' ? true : key === 'second' ? 'seconds' : false}
              value={dates[key] ?? ''}
              onValueChange={(v) => set({ ...dates, [key]: v })}
            />
          </div>
        ))}
        <div>
          <FormLabel optional>日期范围</FormLabel>
          <DateRangePicker presets value={range} onValueChange={change} />
        </div>
        <div>
          <FormLabel>禁用</FormLabel>
          <DatePicker disabled value="2023-04-03" onValueChange={() => {}} />
        </div>
        <div>
          <FormLabel required htmlFor="date-error">
            截止日期
          </FormLabel>
          <DatePicker
            id="date-error"
            required
            invalid={!dates.deadline}
            aria-describedby="date-help"
            value={dates.deadline ?? ''}
            onValueChange={(deadline) => set({ ...dates, deadline })}
          />
          <div id="date-help" style={{ color: dates.deadline ? 'inherit' : 'var(--fasrun-color-danger)' }}>
            {dates.deadline ? '按本地日期计算' : '请选择截止日期'}
          </div>
        </div>
      </div>
    </Card>
  );
}
export function ActionSamples() {
  const [groups, change] = useState<FilterGroup[]>([
    [
      { id: '1', field: 'name', operator: 'contains', values: ['自动化'] },
      { id: '2', field: 'owner', operator: 'contains', values: ['A', 'B'] },
      { id: '3', field: 'time', operator: 'between', values: ['today-30', '2023-04-03'] },
    ],
    [{ id: '4', field: 'status', operator: 'eq', values: ['doing'] }],
  ]);
  const [modal, show] = useState('');
  const [page, setPage] = useState(2);
  const [notice, setNotice] = useState('');
  const close = () => show('');
  const done = () => {
    setNotice('已确认');
    close();
  };
  return (
    <>
      <Card title="按钮与链接">
        <div style={{ display: 'grid', gap: 8 }}>
          {(
            [
              'primary',
              'danger',
              'secondary',
              'danger-outline',
              'default',
              'dashed',
              'rimless',
              'shadow',
              'link',
              'ghost',
            ] as const
          ).map((variant, i) => {
            const Icon = variant.startsWith('danger') ? Trash2 : Pencil;
            return (
              <div
                key={variant}
                style={{
                  ...line,
                  padding: 10,
                  ...(variant === 'ghost'
                    ? { background: 'var(--fasrun-bg-dark)', color: 'var(--fasrun-color-on-dark)' }
                    : {}),
                }}
              >
                <span style={{ width: 90 }}>
                  {
                    [
                      '主按钮',
                      '危险按钮',
                      '次按钮',
                      '危险次按钮',
                      '默认按钮',
                      '虚线按钮',
                      '无边框按钮',
                      '投影按钮',
                      '链接按钮',
                      '幽灵按钮',
                    ][i]
                  }
                </span>
                {(['md', 'sm'] as const).map((size) => (
                  <div style={line} key={size}>
                    <Button variant={variant} size={size}>
                      按钮
                    </Button>
                    <Button variant={variant} size={size} startIcon={<Icon />}>
                      按钮
                    </Button>
                    <Button variant={variant} size={size} endIcon={<ChevronDown />}>
                      按钮
                    </Button>
                    <Button variant={variant} size={size} iconOnly aria-label={variant + ' ' + size}>
                      <Icon />
                    </Button>
                    <Button variant={variant} size={size} disabled>
                      禁用
                    </Button>
                  </div>
                ))}
              </div>
            );
          })}
          {[false, true].map((inverse) => (
            <div
              key={String(inverse)}
              style={{ ...line, padding: 12, background: inverse ? 'var(--fasrun-color-primary)' : undefined }}
            >
              <Link inverse={inverse} href="/specimen">
                组件样张
              </Link>
              <Link inverse={inverse} external href="/specimen">
                新窗口打开
              </Link>
            </div>
          ))}
        </div>
      </Card>
      <CalendarSamples />
      <Card title="筛选器">
        <Filter fields={fields} value={groups} onValueChange={change} resultCount={0} />
      </Card>
      <Card title="模态对话框与气泡确认">
        <div style={line}>
          {['表单', '查看详情', '信息', '警告', '删除', '最高警示'].map((m) => (
            <Button key={m} onClick={() => show(m)}>
              {m}
            </Button>
          ))}
          {(['top', 'bottom', 'left', 'right'] as const).map((arrow, i) => (
            <Popconfirm
              key={arrow}
              title="确认执行此操作？"
              arrow={arrow}
              onConfirm={done}
              onCancel={() => setNotice('已取消')}
            >
              <Button>箭头向{['上', '下', '左', '右'][i]}</Button>
            </Popconfirm>
          ))}
          <span role="status">{notice}</span>
        </div>
      </Card>
      {modal === '表单' ? (
        <Modal
          title="重命名"
          onClose={close}
          footer={
            <>
              <Button onClick={close}>取消</Button>
              <Button variant="primary" onClick={done}>
                确认
              </Button>
            </>
          }
        >
          <FormLabel required htmlFor="rename" help="填写新的显示名称">
            名称
          </FormLabel>
          <Input id="rename" required defaultValue="内容" data-initial-focus="" />
        </Modal>
      ) : modal === '查看详情' ? (
        <Modal title={modal} size="large" pagination={{ current: page, total: 20, onChange: setPage }} onClose={close}>
          第 {page} 项
        </Modal>
      ) : modal ? (
        <ConfirmDialog
          title={modal}
          onClose={close}
          onConfirm={done}
          {...(modal === '最高警示'
            ? { word: '确认删除', confirmLabel: '删除' }
            : { tone: modal === '删除' ? 'danger' : modal === '警告' ? 'warning' : 'info' })}
        >
          {modal === '信息'
            ? '成员已达上限，请联系管理员。'
            : modal === '警告'
              ? '未发布的修改将丢失，确认取消修改？'
              : '删除后将无法恢复，确认删除？'}
        </ConfirmDialog>
      ) : null}
    </>
  );
}
