// @vitest-environment happy-dom
import { act, createRef, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, it, expect, vi } from 'vitest';
import {
  Cascader,
  Checkbox,
  Collapse,
  ConfigProvider,
  Form,
  Input,
  InputNumber,
  Steps,
  Transfer,
  Upload,
  User,
  notification,
  toast,
  type InputTagInstance,
} from './index.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
function mount(content: ReactElement) {
  const node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
  act(() => root.render(content));
  return node;
}
function click(node: HTMLElement) {
  act(() => node.click());
}
function type(input: HTMLInputElement, text: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
afterEach(() => {
  act(() => {
    notification.destroy();
    toast.destroy();
    root.unmount();
  });
  document.body.replaceChildren();
  vi.useRealTimers();
});

it('keeps decimal steps exact above JS number precision and observes bounds', () => {
  const change = vi.fn();
  const node = mount(
    <InputNumber
      stringMode
      defaultValue="1.000000000000000001"
      step="0.000000000000000001"
      max="1.000000000000000002"
      onChange={change}
    />,
  );
  const increase = node.querySelector('button')!;
  click(increase);
  expect(node.querySelector('input')!.value).toBe('1.000000000000000002');
  expect(increase.disabled).toBe(true);
  click(increase);
  expect(change).toHaveBeenCalledExactlyOnceWith('1.000000000000000002');
});

it('toggles visibility without changing the password and clears native input state', () => {
  const node = mount(<Input.Password allowClear defaultValue="secret" />);
  const input = node.querySelector('input')!;
  expect(input.type).toBe('password');
  click(node.querySelector<HTMLButtonElement>('[aria-label="显示密码"]')!);
  expect(input.type).toBe('text');
  expect(input.value).toBe('secret');
  click(node.querySelector<HTMLButtonElement>('[aria-label="清空"]')!);
  expect(input.value).toBe('');
});

it('serializes inserted tags as stable values and renders labels as plain text', () => {
  const ref = createRef<InputTagInstance>();
  const change = vi.fn();
  const node = mount(
    <Input.Tag
      ref={ref}
      blockInValue
      defaultValue="通知"
      options={[{ label: '<b>负责人</b>', value: 'owner' }]}
      onChange={change}
    />,
  );
  act(() => ref.current!.addTag('owner'));
  expect(node.querySelector('b')).toBeNull();
  expect(node.textContent).toBe('通知<b>负责人</b>');
  expect(change).toHaveBeenCalledWith('通知' + ref.current!.getTagText('owner'), [
    { type: 'text', value: '通知' },
    { type: 'tag', value: 'owner' },
  ]);
});

it('validates named controls and submits their current values', async () => {
  const finish = vi.fn();
  const node = mount(
    <Form onFinish={finish}>
      <Form.Item label="名称" name="title" rules={[{ required: true, message: '请填写名称' }]}>
        <Input />
      </Form.Item>
      <Form.Item name="enabled" valuePropName="checked">
        <Checkbox>启用</Checkbox>
      </Form.Item>
    </Form>,
  );
  const submit = () =>
    node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await act(async () => {
    await Promise.resolve();
    submit();
  });
  expect(node.querySelector('[role=alert]')?.textContent).toBe('请填写名称');
  expect(finish).not.toHaveBeenCalled();
  type(node.querySelector('input')!, '测试项目');
  click(node.querySelector<HTMLInputElement>('[type=checkbox]')!);
  await act(async () => {
    await Promise.resolve();
    submit();
  });
  expect(finish).toHaveBeenCalledExactlyOnceWith({ title: '测试项目', enabled: true });
});

it('preserves required members, shares selections across tabs and enforces the selection limit', () => {
  const a = { id: 'a', name: '林夏' },
    b = { id: 'b', name: '唐棠' },
    c = { id: 'c', name: '陈远洋' };
  const change = vi.fn(),
    limit = vi.fn();
  const node = mount(
    <User.Transfer
      tabs={[
        { key: '1', label: '设计', nodeData: [a, b] },
        { key: '2', label: '开发', nodeData: [b, c] },
      ]}
      requiredSelectedValue={[a]}
      maxCheckedSize={2}
      onChange={change}
      onExceed={limit}
    />,
  );
  const boxes = () => node.querySelectorAll<HTMLInputElement>('[type=checkbox]');
  expect(boxes()[0]!.disabled).toBe(true);
  click(boxes()[1]!);
  expect(change).toHaveBeenCalledWith([a, b]);
  const action = (text: string) => click([...node.querySelectorAll('button')].find((v) => v.textContent === text)!);
  action('开发');
  expect(boxes()[0]!.checked).toBe(true);
  click(boxes()[1]!);
  expect(limit).toHaveBeenCalledWith(2);
  type(node.querySelector('input')!, '陈');
  expect(boxes()).toHaveLength(1);
  action('清空');
  expect(change).toHaveBeenLastCalledWith([a]);
  expect(node.querySelector<HTMLButtonElement>('[aria-label=移除林夏]')?.disabled).toBe(true);
});

it('emits a full path only when the final cascader option is chosen', () => {
  const change = vi.fn();
  const child = { value: 2, label: '团队' },
    parent = { value: 1, label: '组织', children: [child] };
  const node = mount(<Cascader options={[parent]} onChange={change} />);
  click(node.querySelector('button')!);
  const row = (label: string) =>
    click([...document.querySelectorAll('button')].find((el) => el.textContent === label)!);
  row('组织');
  expect(change).not.toHaveBeenCalled();
  row('团队');
  expect(change).toHaveBeenCalledWith([1, 2], [parent, child]);
  expect(node.querySelector('button')?.getAttribute('aria-expanded')).toBe('false');
});

it('keeps inactive accordion sections closed and disabled steps inert', () => {
  const move = vi.fn();
  const node = mount(
    <>
      <Steps
        current={0}
        onChange={move}
        items={[{ title: '准备' }, { title: '运行', disabled: true }, { title: '结束' }]}
      />
      <Collapse
        accordion
        items={[
          { key: 1, header: '团队' },
          { key: 2, header: '组织' },
        ]}
      />
    </>,
  );
  const buttons = node.querySelectorAll('button');
  click(buttons[1]!);
  click(buttons[2]!);
  expect(move).toHaveBeenCalledExactlyOnceWith(2);
  click(buttons[3]!);
  click(buttons[4]!);
  expect(buttons[3]!.getAttribute('aria-expanded')).toBe('false');
  expect(buttons[4]!.getAttribute('aria-expanded')).toBe('true');
});

it('keeps uploads local without a destination and ignores rejected files', async () => {
  const changed = vi.fn();
  const node = mount(
    <Upload
      multiple
      beforeUpload={(file) => (file.name === 'ignore' ? Upload.LIST_IGNORE : true)}
      onChange={changed}
    />,
  );
  const input = node.querySelector('input')!;
  Object.defineProperty(input, 'files', { value: [new File([], 'readme'), new File([], 'ignore')] });
  await act(async () => {
    await Promise.resolve();
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  expect(changed).toHaveBeenCalledTimes(1);
  expect(changed.mock.calls[0]?.[0]).toMatchObject({
    file: { status: 'ready', name: 'readme' },
    fileList: [{ name: 'readme' }],
  });
  await act(async () => {
    await Promise.resolve();
    node.querySelector<HTMLButtonElement>('[aria-label=移除readme]')!.click();
  });
  expect(node.textContent).not.toContain('readme');
});

it('replaces keyed feedback, renders one host in nested providers and closes messages', () => {
  vi.useFakeTimers();
  mount(
    <ConfigProvider>
      <ConfigProvider>内容</ConfigProvider>
    </ConfigProvider>,
  );
  act(() => {
    notification.info({ message: '初始', key: 'task' });
    notification.success({ message: '已完成', key: 'task' });
    toast.success('已保存', 500);
  });
  expect(document.body.textContent).not.toContain('初始');
  expect(document.body.textContent.match(/已完成/g)).toHaveLength(1);
  expect(document.body.textContent).toContain('已保存');
  act(() => {
    notification.close('task');
    vi.advanceTimersByTime(1000);
  });
  expect(document.body.textContent).not.toContain('已完成');
  expect(document.body.textContent).not.toContain('已保存');
});

it('selects only filtered and enabled records, with an independent search on the right', () => {
  const change = vi.fn();
  const items = [
    { id: '1', name: '文档' },
    { id: '2', name: '文档库', disabled: true },
    { id: '3', name: '工作台' },
  ];
  const node = mount(
    <Transfer
      dataSource={items}
      defaultKeys={['3']}
      leftConfig={{ showSelectAll: true }}
      rightConfig={{ showSearch: true }}
      onChange={change}
    />,
  );
  type(node.querySelector<HTMLInputElement>('[aria-label=搜索待选项]')!, '文档');
  click(node.querySelector<HTMLInputElement>('[type=checkbox]')!);
  expect(change).toHaveBeenLastCalledWith([items[2], items[0]]);
  type(node.querySelector<HTMLInputElement>('[aria-label=搜索已选项]')!, '工作台');
  expect(node.querySelector('[aria-label=移除文档]')).toBeNull();
  expect(node.querySelector('[aria-label=移除工作台]')).not.toBeNull();
  expect(node.querySelectorAll('[type=checkbox]')).toHaveLength(3);
});
