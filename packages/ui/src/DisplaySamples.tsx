import { useState } from 'react';
import { Users, Star, Send, Check, Copy, Pencil, Inbox } from 'lucide-react';
import { SpecimenCard } from './SpecimenCard.js';
import { Avatar } from './UserAvatar.js';
import { Steps } from './Steps.js';
import { Button, Drawer, Dialog, Card } from './components.js';
import { Action } from './Action.js';
import { Input } from './Input.js';
import { Option } from './Transfer.js';
import { Space, Typography, Result, Percent, List, Skeleton, Timeline } from './Content.js';
import { notification, toast } from './Messages.js';
import { Divider } from './Divider.js';
import { Collapse } from './Collapse.js';
import { Breadcrumb } from './Breadcrumb.js';
import { Popover } from './Popover.js';
import { Badge } from './Badge.js';
import { Loading } from './Loading.js';
import { Progress } from './Progress.js';
import { Tag } from './Tag.js';
import { Tooltip } from './Tooltip.js';
import { Switch } from './Switch.js';
import { Descriptions, Empty } from './Primitives.js';
import { Dropdown } from './Dropdown.js';
const people = ['林夏', '唐棠', '陈远洋', '余帆', '赵晓雨'];
const stages = [
  { title: '创建团队', description: '填写基本信息' },
  { title: '邀请成员', description: '选择协作者' },
  { title: '确认开通', description: '检查团队配置' },
];
function StepSamples() {
  const [step, move] = useState(1);
  const props = { current: step, onChange: move };
  return (
    <SpecimenCard
      names={['Steps']}
      title="步骤条"
      testId="specimen-steps"
      actions={
        <Space>
          <Button size="sm" disabled={!step} onClick={() => move(step - 1)}>
            上一步
          </Button>
          <Button size="sm" type="primary" onClick={() => move((step + 1) % 3)}>
            {step === 2 ? '重新开始' : '下一步'}
          </Button>
        </Space>
      }
    >
      <div className="ds-stack">
        <Steps aria-label="开通流程" items={stages} {...props} />
        <Steps
          items={stages.map((s, i) => ({
            ...s,
            icon: [<Users key="team" />, <Send key="invite" />, <Check key="done" />][i],
          }))}
          labelPlacement="vertical"
          {...props}
        />
        <Steps type="navigation" items={stages.map((s) => ({ title: s.title }))} {...props} />
        <Steps direction="vertical" items={stages} {...props} />
      </div>
    </SpecimenCard>
  );
}
async function copyName(name: string) {
  try {
    await navigator.clipboard.writeText(name);
    toast.success('已复制姓名');
  } catch {
    toast.error('未能访问剪贴板');
  }
}
function MemberSamples() {
  const [text, search] = useState(''),
    [editing, edit] = useState<number>(),
    [draft, change] = useState(''),
    [list, set] = useState(people);
  function rename(i: number) {
    change(list[i]!);
    edit(i);
  }
  function save() {
    if (!draft.trim()) return;
    set(list.map((n, i) => (i === editing ? draft.trim() : n)));
    edit(undefined);
    toast.success('已更新成员名称');
  }
  return (
    <SpecimenCard
      names={['Avatar', 'List', 'Option', 'Highlight', 'Action']}
      title="成员列表与操作项"
      testId="specimen-list"
    >
      <div className="ds-stack">
        <Space wrap size="l">
          {(['nano', 'mini', 'small', 'default', 'large'] as const).map((size) => (
            <Avatar key={size} size={size} content="林夏" subscript="green" description={size} />
          ))}
          <Avatar icon="system" content="系统" shape="square" />
          <Avatar content="机器人" icon={<Star size={16} />} color="purple" />
          <Avatar.Group tooltipProps={{}}>
            {list.map((name, i) => (
              <Avatar content={name} key={i} />
            ))}
          </Avatar.Group>
        </Space>
        <Input.Search
          aria-label="按姓名筛选"
          placeholder="搜索成员"
          value={text}
          onChange={(e) => search(e.target.value)}
        />
        <List
          bordered
          rowKey="i"
          dataSource={list
            .map((name, i) => ({ name, i }))
            .filter((m) => m.name.toLowerCase().includes(text.trim().toLowerCase()))}
          renderItem={({ name, i }) => (
            <List.Item
              actions={
                <Action.Group
                  maxCount={1}
                  items={[
                    { children: '编辑', icon: <Pencil size={14} />, onClick: () => rename(i) },
                    {
                      children: '复制姓名',
                      icon: <Copy size={14} />,
                      onClick: () => void copyName(name),
                    },
                    {
                      children: '恢复初始姓名',
                      disabled: name === people[i],
                      onClick: () => set(list.map((v, n) => (n === i ? people[i]! : v))),
                    },
                  ]}
                />
              }
            >
              <Option
                content={name}
                keyword={text.trim()}
                icon={<Avatar size="small" content={name} tooltipProps={false} />}
                description={i === 0 ? '负责人' : '协作者'}
                tag={i === 0 ? 'self' : undefined}
              />
            </List.Item>
          )}
        />
      </div>
      <Drawer
        title="编辑成员"
        open={editing !== undefined}
        onClose={() => edit(undefined)}
        onOk={save}
        okText="保存"
        okButtonProps={{ disabled: !draft.trim() }}
        mask
      >
        <Input
          aria-label="成员姓名"
          value={draft}
          onChange={(e) => change(e.target.value)}
          onPressEnter={save}
          maxLength={32}
        />
      </Drawer>
    </SpecimenCard>
  );
}
export function DisplaySamples() {
  const [busy, toggle] = useState(false),
    [open, show] = useState(false),
    [expanded, expand] = useState(false);
  return (
    <>
      <MemberSamples />
      <StepSamples />
      <SpecimenCard
        title="导航与内容分区"
        names={['Breadcrumb', 'Divider', 'Collapse', 'Typography', 'Card']}
        testId="specimen-content"
      >
        <Breadcrumb suffix={<Tag color="green">活跃</Tag>}>
          <Breadcrumb.Item onClick={() => toast.info('组织配置')}>组织配置</Breadcrumb.Item>
          <Breadcrumb.Item onClick={() => toast.info('研发中心')}>研发中心</Breadcrumb.Item>
          <Breadcrumb.Item>发布管理</Breadcrumb.Item>
        </Breadcrumb>
        <Divider orientation="left" plain>
          本周发布
        </Divider>
        <div className="ds-fields">
          <Card hoverable title="版本验收" extra={<Action onClick={() => show(true)}>查看详情</Action>}>
            <Typography.Text type="secondary">检查环境、权限与升级范围</Typography.Text>
          </Card>
          <Badge.Ribbon count={123}>
            <Card title="待处理事项">
              <Typography.Text>已按负责人分组</Typography.Text>
            </Card>
          </Badge.Ribbon>
        </div>
        <Divider dashed />
        <Collapse
          accordion
          items={[
            { key: 1, header: '验收清单', extra: <Badge count={2} />, children: '确认全部测试通过，并保存发布记录。' },
            { key: 2, header: '发布说明', children: '通过复核后可安排上线。' },
          ]}
        />
      </SpecimenCard>
      <SpecimenCard
        title="加载与结果"
        names={['Skeleton', 'Loading', 'Result', 'Percent', 'Timeline']}
        testId="specimen-feedback"
        actions={
          <Space size="s">
            加载预览
            <Switch aria-label="加载预览" checked={busy} onCheckedChange={toggle} />
          </Space>
        }
      >
        <div className="ds-fields">
          <div>
            <Skeleton avatar size="middle" title={{ width: '50%' }} />
            <Skeleton avatar title={{ width: '80%' }} />
            <Loading loading={busy} tip="正在更新">
              <Result title="版本已发布" status="success" subTitle="所有检查均通过" />
            </Loading>
          </div>
          <div>
            <Progress percent={75} aria-label="发布进度" />
            <Percent
              dataSource={[
                { key: 'a', name: '已发布', count: 9, color: 'blue' },
                { key: 'b', name: '待确认', count: 2, color: 'orange' },
                { key: 'c', name: '待处理', count: 1, color: 'gray' },
              ]}
            />
            <Timeline
              items={[
                { label: '09:10', children: '创建发布候选' },
                { label: '10:00', children: '自动检查通过', color: 'green' },
                { label: '10:35', children: '确认发布', color: 'green' },
              ]}
            />
          </div>
        </div>
      </SpecimenCard>
      <SpecimenCard
        names={['Drawer', 'Dialog', 'Popover', 'notification', 'toast']}
        testId="specimen-messages"
        title="弹层与消息"
      >
        <Space size="m" wrap>
          <Popover title="发布说明" content="请在发布前完成验收。" footer={true}>
            <Button>气泡卡片</Button>
          </Popover>
          <Button onClick={() => show(true)}>版本详情</Button>
          <Badge dot>
            <Button
              icon={<Inbox />}
              onClick={() =>
                notification.success({ message: '发布完成', description: '验收报告已生成。', closeable: true })
              }
            >
              通知提醒
            </Button>
          </Badge>
          <Dropdown
            items={(['info', 'success', 'warning', 'error'] as const).map((tone, i) => ({
              key: tone,
              label: ['信息', '成功', '警告', '错误'][i],
              onSelect: () => toast[tone](['有新的更新', '已保存设置', '有更改尚未保存', '保存失败'][i]!),
            }))}
          >
            全局提示
          </Dropdown>
          <Tooltip title="当前账号不能发布">
            <Button disabled type="primary">
              发布
            </Button>
          </Tooltip>
          <Button loading>保存中</Button>
        </Space>
        {open && (
          <Dialog
            title="版本详情"
            onClose={() => {
              show(false);
              expand(false);
            }}
            fullscreen={expanded}
            actions={
              <Button variant="rimless" size="sm" onClick={() => expand(!expanded)}>
                {expanded ? '还原' : '最大化'}
              </Button>
            }
            footer={null}
          >
            <Descriptions title="发布记录" column={2}>
              <Descriptions.Item label="类型">常规更新</Descriptions.Item>
              <Descriptions.Item label="状态">已发布</Descriptions.Item>
            </Descriptions>
            <Divider />
            <Empty title="暂无回滚记录" compact />
          </Dialog>
        )}
      </SpecimenCard>
    </>
  );
}
