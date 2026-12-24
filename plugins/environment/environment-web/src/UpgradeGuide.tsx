import { useState } from 'react';
import { Copy, Check } from '@fasrun/ui';

export function validAddress(raw?: string) {
  const base = raw?.replace(/\/+$/, '');
  return base && /^https?:\/\/(?:[\w.-]+|\[[\da-f:]+\])(?::\d+)?(?:\/[\w.~-]+)*$/i.test(base) && URL.canParse(base)
    ? base
    : undefined;
}
export function UpgradeGuide({ address }: { address?: string | undefined }) {
  const [copied, setCopied] = useState('');
  const url = validAddress(address) ?? '控制平面地址';
  return (
    <div style={{ display: 'grid', gap: 6, minWidth: 0, fontSize: 12 }}>
      <span>升级保留本地 mTLS 证书，无需重新生成令牌。</span>
      {['fasrun node upgrade --confirm', 'curl -fsSL ' + url + '/install.sh | sh -s -- --upgrade'].map((command, i) => (
        <div key={command} style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <code style={{ overflowWrap: 'anywhere' }}>
            {i === 1 ? '备选方式 · ' : ''}
            {command}
          </code>
          <button
            className="btn btn-xs btn-secondary"
            disabled={i === 1 && !validAddress(address)}
            aria-label={i === 0 ? '复制升级命令' : '复制备选命令'}
            onClick={() =>
              void navigator.clipboard.writeText(command).then(
                () => setCopied(command),
                () => setCopied('error'),
              )
            }
          >
            {copied === command ? (
              <>
                <Check size={12} />
                已复制
              </>
            ) : (
              <>
                <Copy size={12} />
                复制
              </>
            )}
          </button>
        </div>
      ))}
      {copied === 'error' && <span role="alert">复制失败，请手动复制</span>}
    </div>
  );
}
