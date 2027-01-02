import { useEffect, useState } from 'react';
import { Button, Select, Upload, Alert, SlideOverDrawer, Textarea, ConfirmDialog } from '@fasrun/ui';
import type { ConfigBundleDiff } from '@fasrun/plugin-governance-common';
export type { ConfigBundleDiff } from '@fasrun/plugin-governance-common';
import type { ConfigBundleStrategy } from '@fasrun/plugin-governance-common';
const sections = {
  envTemplates: '环境模板',
  publishedWorkflows: '已发布工作流',
  proactiveRules: '主动工作规则',
  securityPolicyTemplates: '安全策略',
  teamDashboardLayouts: '团队看板',
};
export interface BundleSnapshot {
  id: string;
  label: string;
  createdAt: string;
  appliedBy: string;
  diffSummary: Record<keyof ConfigBundleDiff, number>;
}
interface BundleApi {
  listSnapshots: (signal: AbortSignal) => Promise<{ items: BundleSnapshot[] }>;
  rollbackSnapshot: (id: string) => Promise<ConfigBundleDiff>;
  exportBundle: () => Promise<object>;
  importBundle: (body: object, apply: boolean) => Promise<ConfigBundleDiff>;
}
const maxBytes = 1024 * 1024;
function parseBundle(text: string) {
  if (new TextEncoder().encode(text).byteLength > maxBytes) throw Error();
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error();
  return parsed;
}
export function ConfigBundlePanel({ api }: { api: BundleApi }) {
  const [open, show] = useState(false),
    [busy, mark] = useState(false),
    [error, fail] = useState(false),
    [applied, done] = useState(false);
  const [text, change] = useState(''),
    [diff, set] = useState<ConfigBundleDiff>(),
    [confirm, ask] = useState(false);
  const [strategy, choose] = useState<ConfigBundleStrategy>({}),
    [rows, list] = useState<BundleSnapshot[]>([]),
    [revision, reload] = useState(0),
    [snapshot, select] = useState<BundleSnapshot>(),
    [historyError, historyFail] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    void api
      .listSnapshots(c.signal)
      .then((data) => {
        if (!c.signal.aborted) {
          list(data.items);
          historyFail(false);
        }
      })
      .catch(() => {
        if (!c.signal.aborted) historyFail(true);
      });
    return () => c.abort();
  }, [api, revision]);
  async function rollback(row: BundleSnapshot) {
    mark(true);
    fail(false);
    try {
      const result = await api.rollbackSnapshot(row.id);
      set(result);
      done(true);
      show(true);
      change('');
      reload((n) => n + 1);
    } catch {
      fail(true);
    } finally {
      select(undefined);
      mark(false);
    }
  }
  async function upload(file: File) {
    mark(true);
    fail(false);
    set(undefined);
    done(false);
    change('');
    try {
      if (!file.name.toLowerCase().endsWith('.json') || file.size > maxBytes) throw Error();
      const raw = await file.text();
      parseBundle(raw);
      change(raw);
    } catch {
      fail(true);
    } finally {
      mark(false);
    }
  }
  async function run(action: 'export' | 'preview' | 'apply') {
    mark(true);
    fail(false);
    ask(false);
    try {
      if (action === 'export') {
        const bundle = await api.exportBundle();
        const url = URL.createObjectURL(new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'fasrun-governance.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        set(await api.importBundle({ ...parseBundle(text), strategy }, action === 'apply'));
        if (action === 'apply') reload((n) => n + 1);
        done(action === 'apply');
      }
    } catch {
      fail(true);
    } finally {
      mark(false);
    }
  }
  const warning = (
    <Alert tone="danger">操作失败，请检查迁移包格式（1 MiB 以内的 JSON 对象）、目标组织权限和安全基线。</Alert>
  );
  return (
    <section className="pa-panel">
      <h2>治理配置迁移包</h2>
      <p>已自动剥离全部密钥与业务数据。安全策略变更将进入双人复核队列。</p>
      <p>仅迁移可移植配置。脚本、仓库绑定、含字面参数的工作流等不随包导出。</p>
      <div className="pa-actions">
        <Button loading={busy} onClick={() => void run('export')}>
          下载 JSON 文件
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            show(true);
            fail(false);
            set(undefined);
            change('');
            choose({});
            done(false);
          }}
        >
          导入预览
        </Button>
      </div>
      <h3>迁移快照与回滚台账</h3>
      {historyError ? <Alert tone="warning">快照读取失败，请刷新重试。</Alert> : !rows.length && <p>暂无迁移快照</p>}
      {rows.map((row) => (
        <div className="pa-actions" key={row.id}>
          <strong>{row.label}</strong>
          <time>{new Date(row.createdAt).toLocaleString()}</time>
          <span>{row.appliedBy}</span>
          <span>
            新增 {row.diffSummary.added} · 更新 {row.diffSummary.updated} · 跳过 {row.diffSummary.skipped} · 复核{' '}
            {row.diffSummary.requiresDualApproval}
          </span>
          <Button disabled={busy} onClick={() => select(row)}>
            回滚到此快照
          </Button>
        </div>
      ))}
      {snapshot && (
        <ConfirmDialog
          title="确认回滚到此快照？"
          confirmLabel="确认回滚"
          closeDisabled={busy}
          onClose={() => select(undefined)}
          onConfirm={() => void rollback(snapshot)}
        >
          将恢复 {new Date(snapshot.createdAt).toLocaleString()}{' '}
          快照内的可迁移条目，保留快照之外的配置。安全策略差异将进入双人复核。
        </ConfirmDialog>
      )}
      {!open && error && warning}
      {open && (
        <SlideOverDrawer title="导入治理配置" size="detail" closeDisabled={busy} onClose={() => show(false)}>
          <div className="pa-form">
            <Alert tone="warning">
              按团队名称匹配，未匹配的条目将跳过。工作流写入草稿，变更的主动工作规则将停用。安全策略变更将进入双人复核队列。
            </Alert>
            {!applied && (
              <>
                <Upload
                  disabled={busy}
                  accept=".json"
                  showUploadList={false}
                  beforeUpload={(file) => {
                    void upload(file);
                    return Upload.LIST_IGNORE;
                  }}
                >
                  上传 .json 文件
                </Upload>
                <div className="pa-fields">
                  {(Object.keys(sections) as (keyof typeof sections)[]).map((key) => (
                    <label key={key}>
                      {sections[key]}
                      <Select
                        disabled={busy}
                        aria-label={sections[key]}
                        value={strategy[key] ?? 'overwrite'}
                        onValueChange={(value) => {
                          choose({ ...strategy, [key]: value });
                          set(undefined);
                        }}
                        options={[
                          { value: 'overwrite', label: '覆盖更新' },
                          { value: 'only_add', label: '仅新增' },
                          { value: 'skip', label: '跳过' },
                        ]}
                      />
                    </label>
                  ))}
                </div>
                <Textarea
                  aria-label="迁移包 JSON"
                  placeholder="粘贴迁移包 JSON"
                  rows={10}
                  value={text}
                  disabled={busy}
                  onChange={(e) => {
                    change(e.target.value);
                    set(undefined);
                    done(false);
                  }}
                />
                <Button disabled={!text.trim() || busy} onClick={() => void run('preview')}>
                  预览差异
                </Button>
              </>
            )}
            {error && warning}
            {diff && (
              <>
                <div className="bundle-diff">
                  {(
                    [
                      ['added', '新增'],
                      ['updated', '更新'],
                      ['skipped', '跳过'],
                      ['requiresDualApproval', '需双人复核'],
                    ] as const
                  ).map(([key, title]) => (
                    <div key={key}>
                      <strong>
                        {title} · {diff[key].length}
                      </strong>
                      {diff[key].map((id) => (
                        <p key={id}>{id}</p>
                      ))}
                    </div>
                  ))}
                </div>
                {applied ? (
                  <Alert tone="info">配置已处理，待复核项尚未生效。</Alert>
                ) : (
                  <Button
                    variant="primary"
                    disabled={busy || !(diff.added.length + diff.updated.length + diff.requiresDualApproval.length)}
                    onClick={() => ask(true)}
                  >
                    应用到当前组织
                  </Button>
                )}
              </>
            )}
            {confirm && (
              <ConfirmDialog
                title="确认应用迁移包？"
                confirmLabel="应用"
                onClose={() => ask(false)}
                onConfirm={() => void run('apply')}
              >
                普通配置将更新，安全策略仅提交复核。
              </ConfirmDialog>
            )}
          </div>
        </SlideOverDrawer>
      )}
    </section>
  );
}
