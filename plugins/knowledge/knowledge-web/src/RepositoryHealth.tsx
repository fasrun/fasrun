import { useState } from 'react';
import { Button, Dialog } from '@fasrun/ui';
import type { RepoSettingView, FasfileCacheView, RepositoryTools } from './types.js';

export function hasFasfile(file?: FasfileCacheView) {
  return !!file?.rawYaml.trim() && !file.parsedSummary?.missing;
}
export function connectionLabel(status?: string) {
  switch (status) {
    case 'healthy':
      return '在线';
    case 'disabled':
      return '已停用';
    case 'failed':
    case 'error':
    case 'degraded':
      return '降级';
    default:
      return '待检查';
  }
}
export function mainline(item: RepoSettingView) {
  const s = item.specHealth;
  const failed = !!(s?.mainlineFailed || s?.failingScenarios);
  const measured = !!s?.scenarioCount && !!(s.passingScenarios + s.failingScenarios);
  const healthy = !failed && measured && s?.passingScenarios === s?.scenarioCount && !!s?.traceVerified;
  const rate =
    measured && s
      ? Math.round((100 * s.passingScenarios) / s.scenarioCount) + '% · ' + s.passingScenarios + '/' + s.scenarioCount
      : '待核对';
  return {
    healthy,
    failed,
    label: failed
      ? s?.failingScenarios
        ? s.failingScenarios + ' 场景失败 · ' + rate
        : '主干检查失败'
      : '主干 ' + rate,
  };
}
export function ActiveWorks({ item }: { item: RepoSettingView }) {
  return (
    <div className="rp-list">
      {item.activeWorksSample?.map((w) => (
        <a
          key={w.workKey}
          href={'/works/detail?work=' + encodeURIComponent(w.workKey)}
          target="_blank"
          rel="noreferrer"
        >
          <strong>{w.workKey} ↗</strong> {w.title}
          <small>{w.phase === 'front' ? '前段' : '执行'}</small>
        </a>
      ))}
      {item.activeWorksCount > (item.activeWorksSample?.length ?? 0) && (
        <small>共 {item.activeWorksCount} 项，仅列出权限范围内的近期工作。</small>
      )}
    </div>
  );
}
export function RepositoryDialog({
  item,
  file,
  operations,
  kind,
  close,
  removed,
}: {
  item: RepoSettingView;
  file: FasfileCacheView | undefined;
  operations: RepositoryTools;
  kind: 'onboard' | 'unbind';
  close: () => void;
  removed: () => void;
}) {
  const [name, setName] = useState('');
  const [hours, setHours] = useState('72');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ workKey: string; onboarding: { capabilityCount: number } }>();
  const unbind = kind === 'unbind';
  const blocked = unbind && item.activeWorksCount > 0;
  const allowed = unbind
    ? !blocked && name === item.repo
    : !!file?.branch && Number.isInteger(Number(hours)) && Number(hours) >= 12 && Number(hours) <= 168;
  async function confirm() {
    if (!allowed || busy) return;
    setBusy(true);
    setError('');
    try {
      if (unbind && operations.unbind) {
        await operations.unbind(item.repo);
        removed();
      } else if (!unbind && operations.onboard) setResult(await operations.onboard(item.repo, Number(hours)));
    } catch (e) {
      setError(e instanceof Error ? e.message : '操作未完成，请重试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={unbind ? '安全解绑仓库' : '存量项目接入'}
      onClose={() => {
        if (!busy) close();
      }}
      footer={
        <>
          <Button disabled={busy} onClick={close}>
            {blocked || result ? '关闭' : '取消'}
          </Button>
          {!blocked && !result && (
            <Button variant={unbind ? 'danger' : 'primary'} disabled={!allowed || busy} onClick={() => void confirm()}>
              {busy ? '正在处理…' : unbind ? '确认解绑' : '发起接入工作'}
            </Button>
          )}
        </>
      }
    >
      <div data-fasrun-form="" className="rp-dialog">
        <strong>{item.repo}</strong>
        {blocked ? (
          <>
            <p className="rp-callout rp-bad">
              仍有 {item.activeWorksCount} 项进行中工作，请先结束或取消这些工作再解绑。
            </p>
            <ActiveWorks item={item} />
          </>
        ) : unbind ? (
          <>
            <p>将移除仓库绑定与本地只读缓存。远端代码、历史工作与审计日志均保留。</p>
            <label className="field-group">
              输入完整仓库路径确认解绑
              <input
                className="field-input"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
          </>
        ) : result ? (
          <div role="status">
            接入工作已发起，已生成 {result.onboarding.capabilityCount} 份能力规格草案。
            <a href={'/works/detail?work=' + encodeURIComponent(result.workKey)}>查看 {result.workKey} 进度 ↗</a>
          </div>
        ) : (
          <>
            <span>
              基线分支 · {file?.branch ?? '请先同步默认分支'} {file?.commitSha.slice(0, 8)}
            </span>
            <label className="field-group">
              规格评审时限（小时）
              <input
                className="field-input"
                type="number"
                min={12}
                max={168}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              />
            </label>
            <small>12–168 小时，默认 72 小时</small>
            <div className="rp-callout">
              <b>PR 草案预览</b>
              <p>01 · Fasfile + fasrun.yaml · 团队负责人评审</p>
              <p>02 · 按能力域拆分规格草案 · 设计评审人确认</p>
            </div>
            <p>不直接修改默认分支。接入完成前仍可正常受理工作。</p>
          </>
        )}
        {error && (
          <p role="alert" className="rp-bad">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
