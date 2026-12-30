import { useRef, useState } from 'react';
import { Input, Button } from '@fasrun/ui';

export function useSecretCopy(value: string) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        setMessage('已复制，请妥善保管');
        return;
      }
    } catch {
      /* Some browsers restrict clipboard writes outside secure contexts. */
    }
    input.current?.focus();
    input.current?.select();
    setMessage('已选中，请手动复制');
  }
  return { input, message, copy };
}

export function SecretCopy({
  value,
  label,
  hide,
  copyLabel,
}: {
  copyLabel?: string;
  value: string;
  label: string;
  hide?: () => void;
}) {
  const { input, message, copy } = useSecretCopy(value);
  return (
    <div className="mi-row" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <Input ref={input} aria-label={label} value={value} readOnly onFocus={(e) => e.target.select()} />
      <Button type="button" onClick={() => void copy()}>
        {copyLabel ?? (label.includes('Token') ? '复制 Token' : '复制链接')}
      </Button>
      {hide && (
        <Button type="button" onClick={hide}>
          隐藏
        </Button>
      )}
      {message && <small role="status">{message}</small>}
    </div>
  );
}
