import sheet from './UpgradeGuide.module.css';
import { FormError, Button, Copy, Check } from '@fasrun/ui';
import { belowRecommended } from '@fasrun/plugin-environment-common';
import type { MemberMachineItem, MemberMachinesPageProps } from './MemberMachinesPage.js';
import { useId, useState, useEffect, useRef } from 'react';

export function validAddress(raw?: string) {
  const base = raw?.replace(/\/+$/, '');
  return base && /^https?:\/\/(?:[\w.-]+|\[[\da-f:]+\])(?::\d+)?(?:\/[\w.~-]+)*$/i.test(base) && URL.canParse(base)
    ? base
    : undefined;
}
export function UpgradeGuide({ address }: { address?: string | undefined }) {
  const copyId = useId();
  const [copied, setCopied] = useState('');
  const url = validAddress(address) ?? '控制平面地址';
  return (
    <div className={sheet['stack']}>
      <span>升级保留本地 mTLS 证书，无需重新生成令牌。</span>
      {['fasrun node upgrade --confirm', 'curl -fsSL ' + url + '/install.sh | sh -s -- --upgrade'].map((command, i) => (
        <div key={command} className={sheet['line']}>
          <code className={sheet['code']}>
            {i === 1 ? '备选方式 · ' : ''}
            {command}
          </code>
          <Button
            variant="rimless"
            embedded
            className="btn btn-xs btn-secondary"
            disabled={i === 1 && !validAddress(address)}
            aria-labelledby={copyId + '-' + i + ' ' + copyId + '-' + i + '-purpose'}
            aria-label={i === 0 ? '复制升级命令' : '复制备选命令'}
            onClick={() =>
              void navigator.clipboard.writeText(command).then(
                () => setCopied(command),
                () => setCopied('error'),
              )
            }
          >
            {copied === command ? <Check size={12} /> : <Copy size={12} />}
            <span id={copyId + '-' + i}>{copied === command ? '已复制' : '复制'}</span>
            <span id={copyId + '-' + i + '-purpose'} hidden>
              {i === 0 ? '升级命令' : '备选命令'}
            </span>
          </Button>
        </div>
      ))}
      {copied === 'error' && <FormError as="span">复制失败，请手动复制</FormError>}
    </div>
  );
}

export function versionWarning(node: MemberMachineItem, target?: string) {
  if (node.status === 'incompatible') return '版本不兼容';
  return node.upgradeHint || belowRecommended(node.version, target) ? '建议升级' : '';
}

export function VerifyUpgrade({ node, options }: { node: MemberMachineItem; options: MemberMachinesPageProps }) {
  const target = options.policy?.recommendedVersion;
  const pending = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => () => pending.current?.abort(), []);
  if (!target || !options.pollMachines || node.owned === false) return null;
  async function verify() {
    if (pending.current || !options.pollMachines) return;
    const controller = new AbortController();
    pending.current = controller;
    setChecking(true);
    setMessage('');
    try {
      const fresh = (await options.pollMachines(controller.signal)).find((n) => n.nodeId === node.nodeId);
      if (controller.signal.aborted) return;
      if (!fresh || !['online', 'busy'].includes(fresh.status) || !fresh.version || versionWarning(fresh, target)) {
        setMessage(
          fresh ? '节点当前上报 ' + fresh.version + '，请升级并等待节点重新上线。' : '暂未找到该节点，请刷新列表。',
        );
        return;
      }
      setMessage('已核实节点版本 ' + fresh.version);
      options.onRefresh?.();
    } catch {
      if (!controller.signal.aborted) setMessage('版本核验失败，请稍后重试。');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setChecking(false);
    }
  }
  return (
    <>
      <Button
        variant="primary"
        embedded
        className="btn btn-xs btn-primary"
        disabled={checking}
        onClick={() => void verify()}
      >
        {checking ? '正在核验…' : '标记已升级至 ' + target}
      </Button>
      {message && (
        <span className="version-feedback" role="status">
          {message}
        </span>
      )}
    </>
  );
}
