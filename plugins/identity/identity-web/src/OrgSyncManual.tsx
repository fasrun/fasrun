import { Checkbox, Button, ConfirmDialog, RefreshCw } from '@fasrun/ui';
import { useState } from 'react';

export function OrgSyncManual({
  busy,
  sync,
}: {
  busy: boolean;
  sync: (provider: string, deactivateMissing: boolean) => Promise<void>;
}) {
  const [provider, choose] = useState('feishu');
  const [deactivateMissing, set] = useState(false);
  const [confirm, ask] = useState(false);
  const [running, run] = useState(false);
  const name = provider === 'feishu' ? '飞书' : 'Slack';
  async function start() {
    if (busy || running) return;
    ask(false);
    run(true);
    try {
      await sync(provider, deactivateMissing);
    } finally {
      run(false);
      set(false);
    }
  }
  return (
    <>
      <div className="ods-sources">
        <span>同步来源</span>
        <div className="ods-segment" role="group" aria-label="目录来源">
          {['feishu', 'slack'].map((key) => (
            <Button
              variant="rimless"
              embedded
              key={key}
              type="button"
              aria-pressed={key === provider}
              disabled={busy}
              onClick={() => {
                choose(key);
                set(false);
              }}
            >
              {key === 'feishu' ? '飞书通讯录' : 'Slack 目录'}
            </Button>
          ))}
        </div>
        <Button
          variant="primary"
          disabled={busy || running}
          onClick={() => (deactivateMissing ? ask(true) : void start())}
        >
          <RefreshCw size={14} />
          {running ? '正在同步' : '立即同步'}
          {name}通讯录
        </Button>
      </div>
      <div className="ods-offboard">
        <label>
          <Checkbox labelled disabled={busy} checked={deactivateMissing} onChange={(e) => set(e.target.checked)} />
          对该目录中缺失的已关联成员执行离职
        </label>
        <p role="status">
          {deactivateMissing
            ? '本次同步会对 ' + name + ' 目录中缺失的已关联成员执行五步离职，请确认目录范围完整。'
            : '默认仅新增和更新匹配的成员。勾选后将处理目录中已不存在的关联成员。'}
        </p>
      </div>
      {confirm && (
        <ConfirmDialog
          danger
          title="确认执行含离职处理的通讯录同步？"
          confirmLabel="确认同步并处理离职"
          closeDisabled={busy}
          onClose={() => ask(false)}
          onConfirm={() => void start()}
        >
          同步开始后，所有在 {name} 目录中不存在的已关联账号将自动触发五步离职流程。
        </ConfirmDialog>
      )}
    </>
  );
}
