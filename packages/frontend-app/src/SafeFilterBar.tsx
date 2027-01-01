import { useEffect, useState } from 'react';
import { FILTER_FIELDS, validateFilterAst, type SafeFilterAST } from '@fasrun/contracts-core';
import { Button, Input, Select, Switch, Alert, ConfirmDialog } from '@fasrun/ui';

type Target = keyof typeof FILTER_FIELDS;
type View = {
  id: string;
  name: string;
  scope: 'personal' | 'team';
  teamId: string;
  filterAst: SafeFilterAST;
  isDefault: boolean;
};
export interface SafeFilterBarProps {
  target: Target;
  teamId?: string | undefined;
  lockedTeam?: boolean;
  canShare?: boolean;
  request: <T>(path: string, method?: 'POST' | 'PATCH' | 'DELETE', body?: object, signal?: AbortSignal) => Promise<T>;
  onApply: (ast: SafeFilterAST | null) => void;
}
const labels: Record<string, string> = {
  status: '状态',
  workType: '工作类型',
  repo: '仓库',
  teamId: '团队 ID',
  source: '来源',
  priority: '优先级',
  createdBy: '创建人',
  hasAutopilot: '自动探索',
  action: '动作',
  actorId: '操作者 ID',
  category: '分类',
  riskLevel: '风险级别',
  requestId: '请求号',
  createdAt: '发生时间',
};
const operators = {
  eq: '等于',
  neq: '不等于',
  contains: '包含',
  gte: '大于等于',
  lte: '小于等于',
  in: '在列表中',
  not_in: '不在列表中',
  exists: '存在',
};
type Row = { field: string; op: string; text: string; exists: boolean };
function hasBlankContains(ast: SafeFilterAST): boolean {
  if ('field' in ast) return ast.op === 'contains' && !ast.value.trim();
  if ('not' in ast) return hasBlankContains(ast.not);
  return ('and' in ast ? ast.and : ast.or).some(hasBlankContains);
}
function value(field: string, text: string) {
  if (!text.trim()) throw Error();
  if (field === 'hasAutopilot') {
    if (!['true', 'false'].includes(text)) throw Error();
    return text === 'true';
  }
  if (field === 'priority') {
    if (!Number.isFinite(Number(text))) throw Error();
    return Number(text);
  }
  return text;
}
const base = '/api/entry/v1/saved-views';
export function SafeFilterBar(props: SafeFilterBarProps) {
  return <FilterEditor key={JSON.stringify([props.target, props.teamId])} {...props} />;
}
function FilterEditor({ target, teamId, lockedTeam, canShare, request, onApply }: SafeFilterBarProps) {
  const fields = FILTER_FIELDS[target].filter((k) => !lockedTeam || k !== 'teamId');
  const blank = (): Row => ({ field: fields[0]!, op: 'eq', text: '', exists: true });
  const [rows, setRows] = useState([blank()]),
    [join, setJoin] = useState('and'),
    [open, toggle] = useState(false);
  const [views, list] = useState<View[]>([]),
    [active, select] = useState<View>(),
    [error, fail] = useState(''),
    [busy, mark] = useState(false),
    [rev, reload] = useState(0);
  const [dialog, show] = useState<'create' | 'edit' | 'delete'>(),
    [name, rename] = useState(''),
    [shared, share] = useState(false),
    [isDefault, setDefault] = useState(false);
  const [original, keep] = useState<SafeFilterAST>();
  const editable = active && (active.scope === 'personal' || (canShare && teamId === active.teamId));
  useEffect(() => {
    const ctrl = new AbortController();
    const params = new URLSearchParams({ target, ...(teamId ? { teamId } : {}) });
    void request<{ items: View[] }>(base + '?' + params.toString(), undefined, undefined, ctrl.signal)
      .then((r) => {
        if (!ctrl.signal.aborted)
          list((r.items ?? []).filter((v) => !lockedTeam || v.scope === 'personal' || v.teamId === teamId));
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail('视图加载失败，请刷新重试。');
      });
    return () => ctrl.abort();
  }, [request, target, teamId, rev, lockedTeam]);
  function validate(input: unknown) {
    if (new TextEncoder().encode(JSON.stringify(input)).length > 8192) throw Error();
    const ast = validateFilterAst(input, fields);
    if (hasBlankContains(ast)) throw Error();
    return ast;
  }
  function build() {
    return validate(
      original ?? {
        [join]: rows.map(({ field, op, text, exists }) => ({
          field,
          op,
          ...(op === 'exists'
            ? { value: exists }
            : {
                value:
                  op === 'in' || op === 'not_in'
                    ? text.split(/[,，]/).map((v) => value(field, v.trim()))
                    : op === 'contains'
                      ? text
                      : value(field, text),
              }),
        })),
      },
    );
  }
  function apply(view?: View) {
    try {
      const ast = view ? validate(view.filterAst) : null;
      const group = ast && 'or' in ast ? 'or' : 'and';
      const items = ast ? ('or' in ast ? ast.or : 'and' in ast ? ast.and : [ast]) : [];
      const flat = items.flatMap((n) =>
        'field' in n
          ? [
              {
                field: n.field,
                op: n.op,
                exists: n.op === 'exists' ? (n.value ?? true) : true,
                text: Array.isArray(n.value) ? n.value.join(',') : String(n.value ?? ''),
              },
            ]
          : [],
      );
      setJoin(group);
      setRows(!ast ? [blank()] : flat.length === items.length ? flat : []);
      keep(ast ?? undefined);
      select(view);
      fail('');
      onApply(ast);
    } catch {
      fail('此视图包含超出当前范围的字段或无效条件。');
    }
  }
  function edit(next: Row[]) {
    keep(undefined);
    setRows(next);
  }
  function start(mode: 'create' | 'edit' | 'delete') {
    fail('');
    rename(mode === 'edit' ? (active?.name ?? '') : '');
    share(mode === 'edit' && active?.scope === 'team');
    setDefault(mode === 'edit' && !!active?.isDefault);
    show(mode);
  }
  const invalid = '请检查条件值、字段和类型，最多 32 条、4 层、8 KB。';
  async function save() {
    if (busy) return;
    mark(true);
    fail('');
    try {
      if (dialog === 'delete' && editable) {
        await request(base + '/' + encodeURIComponent(active.id), 'DELETE');
        apply();
      } else {
        if (!name.trim() || name.trim().length > 80) {
          fail('请输入 1 至 80 字的视图名称');
          return;
        }
        let filterAst;
        try {
          filterAst = build();
        } catch {
          fail(invalid);
          return;
        }
        const data = { name: name.trim(), filterAst, isDefault };
        const saved =
          dialog === 'edit' && editable
            ? await request<View>(base + '/' + encodeURIComponent(active.id), 'PATCH', data)
            : await request<View>(base, 'POST', {
                ...data,
                target,
                ...(shared && teamId && canShare ? { scope: 'team', teamId } : { scope: 'personal' }),
              });
        apply(saved);
      }
      reload((n) => n + 1);
      show(undefined);
    } catch {
      fail('视图操作失败，请检查权限后重试。');
    } finally {
      mark(false);
    }
  }
  const message = error && <Alert tone="danger">{error}</Alert>;
  return (
    <section className="fr-view-filter" aria-label="保存视图与条件">
      <div className="fr-view-actions">
        <Button aria-pressed={!active} onClick={() => apply()}>
          全部（默认）
        </Button>
        {views.map((v) => (
          <Button key={v.id} aria-pressed={v.id === active?.id} onClick={() => apply(v)}>
            {v.scope === 'team' ? '团队共享' : '个人'} · {v.name}
            {v.isDefault && <strong>默认</strong>}
          </Button>
        ))}
        <Button aria-expanded={open} onClick={() => toggle(!open)}>
          筛选条件
        </Button>
        {editable && (
          <>
            <Button onClick={() => start('edit')}>管理视图</Button>
            <Button onClick={() => start('delete')}>删除视图</Button>
          </>
        )}
      </div>
      {!dialog && message}
      {open && (
        <>
          <div className="fr-view-actions">
            <Select
              aria-label="组合方式"
              value={join}
              onValueChange={(v) => {
                setJoin(v);
                keep(undefined);
              }}
            >
              <option value="and">满足全部 AND</option>
              <option value="or">满足任一 OR</option>
            </Select>
            <Button disabled={rows.length >= 32} onClick={() => edit([...rows, blank()])}>
              添加条件
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                try {
                  if (!rows.length && !original) {
                    select(undefined);
                    onApply(null);
                  } else onApply(build());
                  fail('');
                } catch {
                  fail(invalid);
                }
              }}
            >
              应用条件
            </Button>
            <Button onClick={() => start('create')}>保存当前视图</Button>
          </div>
          {!rows.length && original && <Alert tone="info">已应用嵌套条件。添加条件将替换当前组合。</Alert>}
          {rows.map((row, i) => {
            const patch = (delta: Partial<Row>) => edit(rows.map((r, index) => (i === index ? { ...r, ...delta } : r)));
            return (
              <div className="fr-view-condition" key={i}>
                <Select
                  aria-label={'字段 ' + (i + 1)}
                  value={row.field}
                  onValueChange={(field) => patch({ field, text: '', op: 'eq', exists: true })}
                >
                  {fields.map((f) => (
                    <option key={f} value={f}>
                      {labels[f]}
                    </option>
                  ))}
                </Select>
                <Select aria-label={'操作符 ' + (i + 1)} value={row.op} onValueChange={(op) => patch({ op })}>
                  {Object.entries(operators).map(([k, title]) => (
                    <option key={k} value={k}>
                      {title}
                    </option>
                  ))}
                </Select>
                {row.op !== 'exists' ? (
                  <Input
                    aria-label={'值 ' + (i + 1)}
                    placeholder={
                      row.field === 'hasAutopilot'
                        ? 'true / false'
                        : row.op.endsWith('in')
                          ? '多个值用逗号分隔'
                          : '条件值'
                    }
                    value={row.text}
                    onChange={(e) => patch({ text: e.target.value })}
                  />
                ) : (
                  <Select
                    aria-label={'存在条件 ' + (i + 1)}
                    value={String(row.exists)}
                    onValueChange={(v) => patch({ exists: v === 'true' })}
                  >
                    <option value="true">存在</option>
                    <option value="false">不存在</option>
                  </Select>
                )}
                <Button aria-label={'删除条件 ' + (i + 1)} onClick={() => edit(rows.filter((_, n) => n !== i))}>
                  删除
                </Button>
              </div>
            );
          })}
        </>
      )}
      {dialog && (
        <ConfirmDialog
          title={dialog === 'create' ? '保存当前视图' : dialog === 'delete' ? '删除视图？' : '管理视图'}
          confirmLabel={dialog === 'delete' ? '确认删除' : '保存'}
          onConfirm={() => void save()}
          onClose={() => {
            if (!busy) {
              show(undefined);
              fail('');
            }
          }}
        >
          {message}
          {dialog === 'delete' ? (
            active?.name
          ) : (
            <div className="fr-panel-stack">
              <Input
                aria-label="视图名称"
                placeholder="视图名称"
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
              {dialog === 'create' && (
                <Select
                  aria-label="视图作用域"
                  value={shared ? 'team' : 'personal'}
                  onValueChange={(s) => share(s === 'team')}
                >
                  <option value="personal">个人私有</option>
                  {canShare && teamId && <option value="team">团队共享</option>}
                </Select>
              )}
              <label>
                <Switch checked={isDefault} onChange={(e) => setDefault(e.target.checked)} />
                设为默认
              </label>
              {dialog === 'edit' && <span>保存后将同步更新视图名称和当前筛选条件。</span>}
            </div>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}
