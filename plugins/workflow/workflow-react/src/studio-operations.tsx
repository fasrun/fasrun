import { useState, useEffect } from 'react';
import { Alert, Button, Dialog, ConfirmDialog, Empty, Input, Switch, Tag, Textarea } from '@fasrun/ui';
import { CreateWorkflowTriggerSchema, type WorkflowTrigger } from '@fasrun/plugin-workflow-common';
import { Choice } from './NodeProperties.js';
import { WorkflowRunInspector } from './viewer.js';
import type { WorkflowStudioApi, StudioDefinition, StudioRun, RunDetail } from './studio-api.js';
type Props = { api: WorkflowStudioApi; defs: StudioDefinition[]; teamId: string | undefined };
const triggerNames = { cron: 'Cron 定时', event: '域事件', webhook: '入站 Webhook' };
function message(err: unknown) {
  return err instanceof Error ? err.message : '操作失败，请重试。';
}
function SecretNotice({ id, secret, close }: { id: string; secret: string; close: () => void }) {
  const [note, set] = useState('');
  return (
    <Dialog title="Webhook 签名密钥" onClose={close}>
      <div className="wfs-form">
        <Alert tone="warning">密钥仅此次可见，请立即复制并安全保存。</Alert>
        <code>{secret}</code>
        <Button
          onClick={() =>
            void navigator.clipboard
              ?.writeText(secret)
              .then(() => set('已复制'))
              .catch(() => set('请手动复制密钥'))
          }
        >
          复制密钥
        </Button>
        <span role="status">{note}</span>
        <code>POST /api/workflow/v1/webhooks/{id}</code>
        <p>X-Fasrun-Webhook-Timestamp 填写当前 Unix 秒数，允许 5 分钟时差。</p>
        <p>
          以密钥对时间戳、英文句点和原始 JSON 请求体拼接的字节计算 HMAC-SHA256，X-Fasrun-Webhook-Signature 填写 sha256=
          后接十六进制摘要。
        </p>
        <Button variant="primary" onClick={close}>
          我已保存
        </Button>
      </div>
    </Dialog>
  );
}
export function TriggerPanel({ api, defs, teamId }: Props) {
  const [rows, set] = useState<WorkflowTrigger[]>(),
    [version, reload] = useState(0);
  const [modal, open] = useState(false),
    [remove, ask] = useState(''),
    [secret, reveal] = useState<{ id: string; secret: string }>();
  const [definition, bind] = useState(''),
    [kind, choose] = useState<WorkflowTrigger['kind']>('cron');
  const [cronExpr, cron] = useState('0 9 * * *'),
    [timezone, zone] = useState('Asia/Shanghai');
  const [topic, event] = useState(''),
    [ast, filter] = useState(''),
    [mode, select] = useState('async_ack');
  const [error, fail] = useState(''),
    [busy, mark] = useState(false);
  const available = defs.filter((d) => d.published && d.status !== 'archived');
  const def = available.find((d) => d.id === definition) ?? available[0];
  useEffect(() => {
    const ctl = new AbortController();
    void api
      .triggers(ctl.signal)
      .then((data) => {
        if (!ctl.signal.aborted) set(data.filter((t) => !teamId || t.teamId === teamId));
      })
      .catch(() => {
        if (!ctl.signal.aborted) fail('触发器加载失败');
      });
    return () => ctl.abort();
  }, [api, teamId, version]);
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    fail('');
    mark(true);
    try {
      await fn();
      open(false);
      ask('');
      reload((x) => x + 1);
    } catch (err) {
      fail(message(err));
    } finally {
      mark(false);
    }
  }
  async function create() {
    if (!def) throw Error('请先发布工作流');
    let filterAst: unknown;
    if (kind === 'event' && ast.trim()) {
      try {
        filterAst = JSON.parse(ast);
      } catch {
        throw Error('筛选条件必须是有效的 JSON。');
      }
    }
    const config = kind === 'webhook' ? { mode } : kind === 'cron' ? { cronExpr, timezone } : { topic, filterAst };
    const input = CreateWorkflowTriggerSchema.safeParse({ definitionId: def.id, teamId: def.teamId, kind, config });
    if (!input.success) throw Error('触发配置无效，请检查 ' + input.error.issues[0]?.path.join('.'));
    const response = await api.createTrigger(input.data);
    if (kind === 'webhook' && response.secret) reveal({ id: response.id, secret: response.secret });
  }
  const alert = error && <Alert tone="danger">{error}</Alert>;
  return (
    <>
      <div className="wfs-row">
        <Button
          variant="primary"
          disabled={!def || busy}
          onClick={() => {
            fail('');
            open(true);
          }}
        >
          新建触发器
        </Button>
        {!def && <small>请先发布工作流</small>}
        <Button
          disabled={busy}
          onClick={() => {
            fail('');
            reload((x) => x + 1);
          }}
        >
          刷新
        </Button>
      </div>
      {!modal && !remove && alert}
      {rows?.length === 0 && <Empty title="暂无触发器" compact />}
      {rows?.map((t) => (
        <div key={t.id} className="wfs-row wfs-panel">
          <Tag color="blue">{triggerNames[t.kind]}</Tag>
          <strong>{defs.find((d) => d.id === t.definitionId)?.name ?? t.definitionId}</strong>
          <code>
            {t.kind === 'cron'
              ? t.config.cronExpr + ' · ' + t.config.timezone
              : t.kind === 'event'
                ? t.config.topic
                : t.config.mode + ' · ' + (t.config.secretFingerprint ?? '')}
          </code>
          {t.kind === 'webhook' && <code>POST /api/workflow/v1/webhooks/{t.id}</code>}
          <Switch
            aria-label={'启用触发器 ' + t.id}
            checked={t.enabled}
            disabled={busy || (!t.enabled && !available.some((d) => d.id === t.definitionId))}
            onCheckedChange={(enabled) =>
              void perform(async () => {
                await api.toggle(t.id, enabled);
              })
            }
          />
          <Button
            danger
            disabled={busy}
            onClick={() => {
              fail('');
              ask(t.id);
            }}
          >
            删除
          </Button>
        </div>
      ))}
      {modal && (
        <Dialog
          title="新建触发器"
          closeDisabled={busy}
          onClose={() => {
            open(false);
            fail('');
          }}
        >
          <div className="wfs-form">
            <Choice
              title="绑定工作流"
              value={def?.id ?? ''}
              set={bind}
              options={available.map((d) => [d.id, d.name + ' · ' + d.teamId])}
            />
            <Choice
              title="触发类型"
              value={kind}
              set={choose}
              options={[
                ['cron', triggerNames.cron],
                ['event', triggerNames.event],
                ['webhook', triggerNames.webhook],
              ]}
            />
            {kind === 'cron' ? (
              <>
                <label>
                  Cron 表达式
                  <Input value={cronExpr} onChange={(e) => cron(e.target.value)} />
                </label>
                <label>
                  时区
                  <Input value={timezone} onChange={(e) => zone(e.target.value)} />
                </label>
              </>
            ) : kind === 'event' ? (
              <>
                <label>
                  事件主题
                  <Input value={topic} onChange={(e) => event(e.target.value)} />
                </label>
                <label>
                  筛选条件 SafeFilterAST（可选）
                  <Textarea value={ast} onChange={(e) => filter(e.target.value)} />
                </label>
              </>
            ) : (
              <Choice
                title="响应模式"
                value={mode}
                set={select}
                options={[
                  ['async_ack', '异步接收'],
                  ['sync_wait', '同步等待（最多 15 秒）'],
                ]}
              />
            )}
            {alert}
            <Button variant="primary" disabled={busy} onClick={() => void perform(create)}>
              确认创建
            </Button>
          </div>
        </Dialog>
      )}
      {remove && (
        <ConfirmDialog
          danger
          title="删除触发器"
          closeDisabled={busy}
          onClose={() => {
            ask('');
            fail('');
          }}
          onConfirm={() => void perform(() => api.removeTrigger(remove))}
        >
          删除后将无法再通过此入口启动工作流。{alert}
        </ConfirmDialog>
      )}
      {secret && <SecretNotice {...secret} close={() => reveal(undefined)} />}
    </>
  );
}
const runStatus = { running: '运行中', waiting: '等待唤醒', failed: '失败', resolved: '已完成', aborted: '已中止' };
export function RunHistory({ api, defs, teamId, initialId }: Props & { initialId: string }) {
  const [runs, list] = useState<StudioRun[]>(),
    [id, select] = useState(initialId),
    [detail, load] = useState<RunDetail>();
  const [error, fail] = useState(''),
    [busy, mark] = useState(false),
    [version, reload] = useState(0),
    [abort, confirm] = useState(false);
  useEffect(() => {
    const ctl = new AbortController();
    void api
      .runs(ctl.signal)
      .then((data) => {
        if (!ctl.signal.aborted) list(data.filter((r) => !teamId || r.teamId === teamId));
      })
      .catch(() => {
        if (!ctl.signal.aborted) fail('运行历史加载失败');
      });
    return () => ctl.abort();
  }, [api, teamId, version]);
  const selected = id || runs?.[0]?.id;
  const row = detail?.id === selected ? detail : undefined;
  useEffect(() => {
    if (!selected) return;
    const ctl = new AbortController();
    let stop: (() => void) | undefined;
    let pending = false,
      dirty = false;
    async function refresh() {
      if (pending) {
        dirty = true;
        return;
      }
      pending = true;
      try {
        const run = await api.detail(selected!, ctl.signal);
        if (ctl.signal.aborted) return;
        if (run.id !== selected || (teamId && teamId !== run.teamId)) throw Error('运行范围不一致');
        load(run);
        list((old) => old?.map((x) => (x.id === run.id ? run : x)));
        if (run.status === 'running' || run.status === 'waiting')
          stop ??= api.subscribe(
            run.id,
            () => void refresh(),
            (message) => {
              if (!ctl.signal.aborted) fail(message);
            },
          );
        else stop?.();
      } catch (err) {
        if (!ctl.signal.aborted) fail(message(err));
      } finally {
        pending = false;
        if (dirty && !ctl.signal.aborted) {
          dirty = false;
          void refresh();
        }
      }
    }
    void refresh();
    return () => {
      ctl.abort();
      stop?.();
    };
  }, [api, selected, teamId, version]);
  async function command(type: 'pause' | 'resume' | 'abort') {
    if (!row || busy) return;
    mark(true);
    fail('');
    try {
      await api.command(row.id, type);
      reload((x) => x + 1);
    } catch (err) {
      fail(message(err));
    } finally {
      mark(false);
      confirm(false);
    }
  }
  return (
    <>
      <div className="wfs-row">
        <Button
          onClick={() => {
            fail('');
            reload((x) => x + 1);
          }}
        >
          刷新运行
        </Button>
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
      <div className="wfs-history">
        <aside className="wfs-list">
          {runs?.map((item) => (
            <Button
              className="wfs-item"
              key={item.id}
              aria-pressed={item.id === selected}
              disabled={busy}
              onClick={() => {
                fail('');
                select(item.id);
              }}
            >
              <strong>
                {defs.find((d) => d.id === item.definitionId)?.name ?? item.definitionId} · v{item.definitionVersion}
              </strong>
              <small>
                {item.id} · {item.triggerKind}
              </small>
              <Tag>{item.commandState === 'paused' ? '已暂停' : runStatus[item.status]}</Tag>
            </Button>
          ))}
          {runs?.length === 0 && <Empty compact title="暂无运行记录" />}
        </aside>
        {row && (
          <div className="wfs-form wfs-panel">
            <div className="wfs-row">
              <strong>
                {runStatus[row.status]} · {row.durationMs} ms
              </strong>
              {['running', 'waiting'].includes(row.status) && (
                <>
                  <Button
                    disabled={busy}
                    onClick={() => void command(row.commandState === 'paused' ? 'resume' : 'pause')}
                  >
                    {row.commandState === 'paused' ? '继续' : '暂停'}
                  </Button>
                  <Button disabled={busy} danger onClick={() => confirm(true)}>
                    中止
                  </Button>
                </>
              )}
            </div>
            <WorkflowRunInspector nodes={row.nodes} />
            {abort && (
              <ConfirmDialog
                danger
                title="中止运行"
                closeDisabled={busy}
                onClose={() => confirm(false)}
                onConfirm={() => void command('abort')}
              >
                中止后无法继续此运行。
              </ConfirmDialog>
            )}
          </div>
        )}
      </div>
    </>
  );
}
