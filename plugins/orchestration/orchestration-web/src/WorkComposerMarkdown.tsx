import { FormError, Button, Textarea } from '@fasrun/ui';
import markdown from './ComposerMarkdown.module.css';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import type { CreateWorkPageProps } from './CreateWorkPage.js';
import { markdownPreview } from './WorkComposerMarkdownPreview.js';
import { markdownIcons } from './WorkComposerMarkdownIcons.js';

const modes = { edit: '编辑', split: '分栏', preview: '预览' } as const;
const tools = [
  ['h3', '三级标题 (###)', '\n### ', '小节标题', '\n'],
  ['bold', '加粗 (⌘B)', '**', '加粗文本', '**'],
  ['italic', '斜体 (⌘I)', '*', '斜体文本', '*'],
  ['code', '行内代码 (⌘E)', '`', 'code', '`'],
  ['codeblock', '代码块', '\n```ts\n', '// 代码片段', '\n```\n'],
  ['ul', '无序列表', '\n- ', '列表项', ''],
  ['task', '验收任务清单 (- [ ])', '\n- [ ] ', '待验收项', ''],
  ['quote', '引用块', '\n> ', '引用说明', ''],
  ['table', '插入表格', '\n| 维度 | 说明 |\n| --- | --- |\n| 示例 | ', '填写内容', ' |\n'],
] as const;
const template = `### 背景与目标
- 背景：
- 目标：

### 范围与边界
- 包含：
- 不包含：

### 验收清单
- [ ] 主要场景：
- [ ] 边界与异常场景：
- [ ] 验证方式与预期结果：`;
type Range = { start: number; end: number };
type Entry = { id: string; title: string };
type Props = {
  value: string;
  startInEditMode?: boolean;
  change: (value: string) => void;
  knowledge: readonly Entry[];
  repo: string;
  loadSpecs: CreateWorkPageProps['loadSpecs'];
};

function References({
  repo,
  knowledge,
  loadSpecs,
  choose,
}: Pick<Props, 'repo' | 'knowledge' | 'loadSpecs'> & { choose: (text: string) => void }) {
  const [specs, setSpecs] = useState<readonly Entry[] | null>();
  useEffect(() => {
    if (!loadSpecs) return;
    const controller = new AbortController();
    void loadSpecs(repo, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setSpecs(items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSpecs(null);
      });
    return () => controller.abort();
  }, [repo, loadSpecs]);
  return (
    <div className="md-mention-popover" role="group" aria-label="引用知识与工作流 / 现行规格">
      <strong>引用知识与工作流 / 现行规格</strong>
      {knowledge.map((item) => (
        <Button
          variant="rimless"
          embedded
          key={'k' + item.id}
          type="button"
          onClick={() => choose('「' + item.title + '」')}
        >
          {item.title}
          <small>知识</small>
        </Button>
      ))}
      {specs?.map((item) => (
        <Button
          variant="rimless"
          embedded
          key={'s' + item.id}
          type="button"
          onClick={() => choose('#' + item.id + ' ')}
        >
          #{item.id} {item.title}
          <small>现行规格</small>
        </Button>
      ))}
      {loadSpecs && specs === undefined ? (
        <span role="status">正在读取现行规格…</span>
      ) : specs === null ? (
        <span role="status">现行规格暂不可用</span>
      ) : !knowledge.length && !specs?.length ? (
        <span role="status">暂无可引用的知识或规格</span>
      ) : null}
    </div>
  );
}

function selection(input: HTMLTextAreaElement): Range {
  return { start: input.selectionStart, end: input.selectionEnd };
}

export function WorkComposerMarkdown({ value, change, knowledge, repo, loadSpecs, startInEditMode }: Props) {
  const [mode, setMode] = useState<keyof typeof modes>(startInEditMode ? 'edit' : 'split');
  const [mention, setMention] = useState<Range>();
  const [warning, setWarning] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const caret = useRef<Range | undefined>(undefined);
  const leave = useRef(false);
  const help = useId();
  const undo = useRef<{ before: string; after: string; range: Range }[]>([]);
  useLayoutEffect(() => {
    const target = input.current;
    if (target && caret.current) {
      target.focus({ preventScroll: true });
      target.setSelectionRange(caret.current.start, caret.current.end);
    }
    caret.current = undefined;
    if (undo.current.at(-1)?.after !== value) undo.current = [];
    setWarning('');
    setMention((prev) => (prev && value.slice(prev.start, prev.end) === '#' ? prev : undefined));
  }, [value]);
  function update(next: string, range: Range) {
    if (next.length > 4000) {
      setWarning('插入后说明将超过 4000 字。');
      return false;
    }
    undo.current.push({ before: value, after: next, range });
    if (undo.current.length > 50) undo.current.shift();
    change(next);
    return true;
  }
  function insert(range: Range, text: string, start = text.length, end = start) {
    setMention(undefined);
    const next = value.slice(0, range.start) + text + value.slice(range.end);
    if (next === value || !update(next, range)) return;
    caret.current = { start: range.start + start, end: range.start + end };
  }
  function format([, , prefix, fallback, suffix]: (typeof tools)[number]) {
    const range = selection(input.current!);
    const selected = value.slice(range.start, range.end);
    const text = prefix + (selected || fallback) + suffix;
    if (selected) insert(range, text);
    else insert(range, text, prefix.length, prefix.length + fallback.length);
  }
  function onKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    const target = event.currentTarget;
    if (event.key === 'Escape' && !leave.current) {
      event.preventDefault();
      if (mention) setMention(undefined);
      else leave.current = true;
      return;
    }
    const exiting = leave.current;
    leave.current = false;
    if (event.key === 'Tab') {
      if (mention && !event.shiftKey) {
        const first = target.parentElement?.querySelector<HTMLButtonElement>('.md-mention-popover button');
        if (first) {
          event.preventDefault();
          first.focus();
          return;
        }
      }
      if (!exiting && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        insert(selection(target), '  ');
      }
      return;
    }
    if (!event.ctrlKey && !event.metaKey) return;
    const key = event.key.toLowerCase();
    const tool = key === 'b' ? tools[1] : key === 'i' ? tools[2] : key === 'e' ? tools[3] : undefined;
    if (tool) {
      event.preventDefault();
      format(tool);
    }
    if (key === 'z' && !event.shiftKey && undo.current.length) {
      const previous = undo.current.pop()!;
      event.preventDefault();
      caret.current = previous.range;
      change(previous.before);
    }
  }
  const { done, total, content } = markdownPreview(value, (next) => update(next, selection(input.current!)));
  const empty = !value.trim();
  function addTemplate() {
    if (empty) insert({ start: 0, end: value.length }, template);
  }
  return (
    <div
      className={['md-editor', markdown['editor']].join(' ')}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setMention(undefined);
      }}
      onKeyDown={(e) => {
        if (mention && e.key === 'Escape' && !e.nativeEvent.isComposing) {
          e.stopPropagation();
          e.preventDefault();
          setMention(undefined);
          input.current?.focus();
        }
      }}
    >
      <div className="md-toolbar">
        <div className="md-modes" role="group" aria-label="Markdown 视图">
          {(Object.keys(modes) as (keyof typeof modes)[]).map((key) => (
            <Button
              variant="rimless"
              embedded
              key={key}
              type="button"
              aria-pressed={mode === key}
              onClick={() => {
                setMode(key);
                setMention(undefined);
              }}
            >
              {modes[key]}
            </Button>
          ))}
        </div>
        {mode === 'preview' ? (
          <span>实时渲染态 · 可直接勾选验收清单</span>
        ) : (
          <div className="md-tools" role="group" aria-label="Markdown 格式">
            {tools.map((tool) => (
              <Button
                variant="rimless"
                embedded
                type="button"
                className="md-tool-btn"
                key={tool[0]}
                data-fmt={tool[0]}
                title={tool[1]}
                aria-label={tool[1]}
                onClick={() => format(tool)}
              >
                {markdownIcons[tool[0]]}
              </Button>
            ))}
            <Button
              variant="rimless"
              embedded
              type="button"
              className="md-tool-btn"
              data-fmt="ref"
              title="插入 # 规格引用"
              aria-expanded={!!mention}
              onClick={() => {
                const target = input.current!;
                target.focus();
                setMention(mention ? undefined : selection(target));
              }}
            >
              {markdownIcons.ref}引用
            </Button>
          </div>
        )}
      </div>
      <div className={'md-body mode-' + mode}>
        <div className="md-source-wrap" hidden={mode === 'preview'}>
          <Textarea
            embedded
            ref={input}
            id="wc-goal"
            className="md-textarea"
            name="goal"
            data-testid="create-work-goal"
            maxLength={4000}
            value={value}
            aria-describedby={help}
            placeholder="支持 GFM Markdown 语法：标题、代码块、表格与 - [ ] 验收清单（输入 # 引用规格或知识）"
            onKeyDown={onKey}
            onBlur={() => {
              leave.current = false;
            }}
            onClick={() => setMention(undefined)}
            onChange={(e) => {
              const { value: next, selectionStart: pos } = e.currentTarget;
              change(next);
              setMention(pos > 0 && next[pos - 1] === '#' ? { start: pos - 1, end: pos } : undefined);
            }}
          />
          {mention && (
            <References
              key={repo}
              repo={repo}
              knowledge={knowledge}
              loadSpecs={loadSpecs}
              choose={(text) => insert(mention, text)}
            />
          )}
        </div>
        {mode !== 'edit' && (
          <div className="md-preview" role="region" aria-label="Markdown 预览" tabIndex={0}>
            {empty ? (
              <div className="md-empty">
                暂无目标与验收标准内容
                <Button variant="rimless" embedded type="button" onClick={addTemplate}>
                  插入验收标准模板
                </Button>
              </div>
            ) : (
              content
            )}
          </div>
        )}
      </div>
      <div className="md-footer">
        <span id={help} title="Tab 插入两个空格，按 Esc 后按 Tab 移出编辑区">
          支持 GFM Markdown 语法 · 输入 # 引用规格或知识<span className="md-sr">。Tab 缩进，Esc 后按 Tab 离开</span>
          {empty && (
            <Button variant="rimless" embedded type="button" onClick={addTemplate}>
              插入验收模板
            </Button>
          )}
        </span>
        <div className="md-footer-stats">
          {total > 0 && (
            <span data-complete={done === total}>
              验收清单 {done}/{total}
            </span>
          )}
          <span className={value.length > 3200 ? markdown['overLimit'] : undefined}>{value.length} / 4000</span>
        </div>
      </div>
      {warning && <FormError as="div">{warning}</FormError>}
    </div>
  );
}
