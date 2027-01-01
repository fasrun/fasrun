import { useState } from 'react';
import { Button, Alert, SlideOverDrawer, Textarea, ConfirmDialog } from '@fasrun/ui';
import type { ConfigBundleDiff } from '@fasrun/plugin-governance-common';
export type { ConfigBundleDiff } from '@fasrun/plugin-governance-common';
interface BundleApi {
  exportBundle: () => Promise<object>;
  importBundle: (body: object, apply: boolean) => Promise<ConfigBundleDiff>;
}
export function ConfigBundlePanel({ api }: { api: BundleApi }) {
  const [open, show] = useState(false),
    [busy, mark] = useState(false),
    [error, fail] = useState(false),
    [applied, done] = useState(false);
  const [text, change] = useState(''),
    [diff, set] = useState<ConfigBundleDiff>(),
    [confirm, ask] = useState(false);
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
        set(await api.importBundle(JSON.parse(text) as object, action === 'apply'));
        done(action === 'apply');
      }
    } catch {
      fail(true);
    } finally {
      mark(false);
    }
  }
  const warning = <Alert tone="danger">操作失败，请检查迁移包格式、目标组织权限和安全基线。</Alert>;
  return (
    <section className="pa-panel">
      <h2>治理配置迁移包</h2>
      <p>已自动剥离全部密钥与业务数据。安全策略变更将进入双人复核队列。</p>
      <p>仅迁移可移植配置。脚本、仓库绑定、含字面参数的工作流等不随包导出。</p>
      <div className="pa-actions">
        <Button loading={busy} onClick={() => void run('export')}>
          导出治理配置
        </Button>
        <Button
          disabled={busy}
          onClick={() => {
            show(true);
            fail(false);
            set(undefined);
            change('');
            done(false);
          }}
        >
          导入预览
        </Button>
      </div>
      {!open && error && warning}
      {open && (
        <SlideOverDrawer title="导入治理配置" size="detail" closeDisabled={busy} onClose={() => show(false)}>
          <div className="pa-form">
            <Alert tone="warning">
              按团队名称匹配，未匹配的条目将跳过。工作流写入草稿，变更的主动工作规则将停用。安全策略变更将进入双人复核队列。
            </Alert>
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
            {error && warning}
            {diff && (
              <>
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
