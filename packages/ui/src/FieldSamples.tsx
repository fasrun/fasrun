import { useState, useRef } from 'react';
import { Clock, AtSign, Folder, Star, Layers, CalendarDays, Flag, BookOpen } from 'lucide-react';
import { SpecimenCard } from './SpecimenCard.js';
import { Input, type InputInstance } from './Input.js';
import type { InputTagInstance } from './TagInput.js';
import { Button } from './components.js';
import { InputNumber } from './InputNumber.js';
import { NumberInput } from './NumberInput.js';
import { Space } from './Content.js';
import { Form } from './Form.js';
import { Checkbox } from './Checkbox.js';
import { Radio, Segmented } from './Choice.js';
import { Cascader, TreeSelect } from './TreeSelect.js';
import { Select } from './Select.js';
import { Action } from './Action.js';
import { IconPicker } from './Popover.js';
import { InlineEdit } from './InlineEdit.js';
import { Upload } from './Upload.js';
import { User, Transfer } from './Transfer.js';
import { toast } from './Messages.js';

const members = [
  { id: 'lin', name: '林夏', email: 'xia@example.com' },
  { id: 'tang', name: '唐棠', email: 'tang@example.com' },
  { id: 'chen', name: '陈远洋', email: 'chen@example.com' },
  { id: 'yu', name: '余帆', email: 'yu@example.com' },
];
const groups = [
  { key: 'design', name: '设计团队', nodeData: members.slice(0, 3) },
  { key: 'dev', name: '研发团队', nodeData: members.slice(1) },
];
const tools = ['工作台', '知识库', '洞察'];
const entries = tools.map((name, i) => ({ id: String(i), name, icon: <Folder size={16} /> }));
const icons = [
  { name: '星标', icon: <Star /> },
  { name: '文件夹', icon: <Folder /> },
  { name: '图层', icon: <Layers /> },
  { name: '日期', icon: <CalendarDays /> },
  { name: '旗帜', icon: <Flag /> },
  { name: '书籍', icon: <BookOpen /> },
];
export function FieldSamples() {
  const [quantity, setQuantity] = useState<number | null>(null),
    [selected, select] = useState(['工作台']);
  const tag = useRef<InputTagInstance>(null),
    field = useRef<InputInstance>(null);
  const [layout, setLayout] = useState<'vertical' | 'horizontal' | 'inline'>('vertical');
  return (
    <>
      <SpecimenCard names={['Input']} title="输入框" testId="specimen-input">
        <div className="ds-fields">
          <div>
            名称与计数
            <Input aria-label="视图名称" placeholder="请输入视图名称" maxLength={32} />
          </div>
          <div>
            前后缀
            <Input
              prefix={<AtSign size={16} />}
              showPrefixLine
              addonAfter="@example.com"
              aria-label="邮箱前缀"
              defaultValue="lin"
              allowClear
            />
          </div>
          <div>
            带操作的输入框
            <Input
              instanceRef={field}
              aria-label="工作编号"
              defaultValue="PY-1051"
              suffix={<Action onClick={() => field.current?.focus({ cursor: 'all' })}>全选</Action>}
              showSuffixLine
            />
          </div>
          <div>
            失焦校验
            <Input
              aria-label="项目代码"
              placeholder="输入 2–8 位大写字母"
              rules={[{ required: true, pattern: /^[A-Z]{2,8}$/, message: '请输入 2–8 位大写字母' }]}
            />
          </div>
          <div>
            <code>Input.Password</code>
            <Input.Password autoComplete="new-password" aria-label="密码示例" placeholder="输入密码" />
          </div>
          <div>
            <code>Input.Search</code>
            <Input.Search
              aria-label="搜索工作"
              placeholder="输入后按回车"
              onSearch={(v) => toast.info(v ? '搜索「' + v + '」' : '已清空搜索')}
            />
          </div>
          <div>
            <code>Input.TextArea</code>
            <Input.TextArea
              aria-label="工作说明"
              placeholder="补充工作说明"
              showCount
              autoSize={{ minRows: 2, maxRows: 5 }}
              maxLength={256}
              allowClear
            />
          </div>
          <div>
            <code>Input.Tag</code>
            <Input.Tag
              aria-label="通知模板"
              options={[
                { label: '负责人', value: 'owner' },
                { label: '工作编号', value: 'code' },
              ]}
              defaultValue="请 #tag{#owner#}tag# 复核 "
              ref={tag}
            />
            <Space size="m">
              <Action onClick={() => tag.current?.addTag('owner')}>插入负责人</Action>
              <Action onClick={() => tag.current?.addTag('code')}>插入编号</Action>
            </Space>
          </div>
        </div>
      </SpecimenCard>
      <SpecimenCard names={['InputNumber', 'NumberInput']} title="数字输入框" testId="specimen-number-input">
        <div className="ds-fields">
          <div>
            基础输入
            <NumberInput aria-label="数量" placeholder="请输入数字" value={quantity} onValueChange={setQuantity} />
          </div>
          <div>
            步进 0.5 · 范围 0–24
            <InputNumber
              aria-label="登记工时"
              defaultValue={8}
              prefix={<Clock size={16} />}
              min={0}
              max={24}
              precision={2}
              autoFillZeros
              step={0.5}
              addonAfter="小时"
            />
          </div>
          <div>
            格式化展示
            <InputNumber
              aria-label="预算"
              defaultValue={12500}
              min={0}
              addonBefore="¥"
              formatter={(v, info) => (info.userTyping ? info.input : Number(v).toLocaleString('en-US'))}
              parser={(v) => v.replaceAll(',', '')}
            />
          </div>
          <div>
            高精度小数
            <InputNumber
              aria-label="高精度示例"
              stringMode
              step="0.000000000000000001"
              defaultValue="1.000000000000000001"
            />
          </div>
        </div>
      </SpecimenCard>
      <SpecimenCard names={['Checkbox', 'Radio', 'Segmented', 'Space']} title="选项与间距" testId="specimen-choice">
        <div className="ds-stack">
          <Space wrap size="l">
            <Checkbox
              checked={selected.length === tools.length}
              indeterminate={!!selected.length && selected.length < tools.length}
              onChange={(e) => select(e.target.checked ? tools : [])}
            >
              全选
            </Checkbox>
            <Checkbox.Group aria-label="模块" options={tools} value={selected} onChange={select} />
          </Space>
          <Radio.Group aria-label="可见范围" options={['仅自己', '团队', '组织']} defaultValue="团队" />
          <Space wrap size="xl">
            <Radio.Group aria-label="优先级" optionType="button" defaultValue="P2" options={['P1', 'P2', 'P3']} />
            <Segmented aria-label="统计周期" options={['日', '周', '月']} defaultValue="周" />
          </Space>
          <Space.Compact>
            <Input placeholder="输入工作编号" aria-label="快速定位" />
            <Button type="primary" onClick={() => toast.info('这是组合控件示例')}>
              定位
            </Button>
          </Space.Compact>
        </div>
      </SpecimenCard>
      <SpecimenCard
        names={['Cascader', 'TreeSelect', 'IconPicker', 'InlineEdit']}
        title="层级选择与内联编辑"
        testId="specimen-pickers"
      >
        <div className="ds-fields">
          <div>
            级联菜单
            <Cascader
              aria-label="选择工作区域"
              showSearch
              options={['产品', '研发'].map((label) => ({
                value: label,
                label,
                children: tools.map((v) => ({ value: v, label: v })),
              }))}
            />
          </div>
          <div>
            树选择器
            <TreeSelect
              aria-label="选择分组"
              treeData={groups.map((g) => ({
                key: g.key,
                title: g.name,
                selectable: false,
                children: g.nodeData.map((m) => ({ key: g.key + m.id, title: m.name })),
              }))}
              showSearch
              multiple
            />
          </div>
          <div>
            图标选择器
            <IconPicker options={[{ type: 'icon', icons, showSearch: true }, { type: 'emoji' }]}>
              {(v) => <Button startIcon={v?.icon ?? <Star />}>{v?.name ?? '选择图标'}</Button>}
            </IconPicker>
          </div>
          <div>
            点击编辑 · 回车保存，Esc 取消
            <InlineEdit.Input defaultValue="新版本验收" bordered aria-label="编辑工作标题" />
          </div>
        </div>
      </SpecimenCard>
      <SpecimenCard
        names={['Form', 'Upload']}
        testId="specimen-form"
        title="表单与上传"
        actions={
          <Segmented
            aria-label="表单布局"
            value={layout}
            options={[
              { label: '纵向', value: 'vertical' },
              { label: '横向', value: 'horizontal' },
              { label: '行内', value: 'inline' },
            ]}
            onChange={(v) => setLayout(v as typeof layout)}
          />
        }
      >
        <div className="ds-stack">
          <Form
            layout={layout}
            initialValues={{ kind: '需求' }}
            onFinish={(v) => toast.success('已提交示例「' + String(v['title']) + '」')}
          >
            <Form.Item name="title" label="工作标题" rules={[{ required: true, message: '请填写工作标题' }]}>
              <Input allowClear placeholder="输入工作标题" maxLength={60} />
            </Form.Item>
            <Form.Item name="kind" label="工作类型">
              <Select options={['需求', '缺陷', '任务'].map((value) => ({ label: value, value }))} />
            </Form.Item>
            <Space size="s">
              <Button htmlType="submit" type="primary">
                提交示例
              </Button>
              <Button htmlType="reset">重置</Button>
            </Space>
          </Form>
          <Upload.Picture multiple accept="image/*" maxCount={3} />
          <small>最多选取三张图片，仅在本地预览。</small>
        </div>
      </SpecimenCard>
      <SpecimenCard
        names={['UserSelect', 'UserTransfer', 'Transfer']}
        title="成员选择与穿梭框"
        testId="specimen-transfer"
      >
        <div className="ds-stack">
          <code>User.Select</code>
          <User.Select
            aria-label="选择协作者"
            allowClear
            options={members.map((m) => ({ label: m.name, value: m.id, description: m.email }))}
          />
          <code>User.Transfer</code>
          <User.Transfer tabs={groups} requiredSelectedValue={members.slice(0, 1)} defaultKeys={['chen']} />
          <code>Transfer</code>
          <Transfer
            dataSource={entries}
            leftConfig={{ showSelectAll: true }}
            rightConfig={{ showSearch: true }}
            defaultKeys={['1']}
          />
        </div>
      </SpecimenCard>
    </>
  );
}
