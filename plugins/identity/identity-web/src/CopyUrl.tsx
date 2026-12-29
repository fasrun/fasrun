import { useRef, useState } from 'react';
import { Button, Input, Copy } from '@fasrun/ui';
export function CopyUrl({ label, value }: { label: string; value: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [feedback, set] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      set('已复制');
    } catch {
      ref.current?.select();
      set('已选中，请手动复制');
    }
  }
  return (
    <div className="oa-copy">
      <label>
        {label}
        <Input ref={ref} value={value} readOnly onFocus={(e) => e.target.select()} />
      </label>
      <Button type="button" onClick={() => void copy()}>
        <Copy size={14} />
        复制 URL
      </Button>
      {feedback && <small role="status">{feedback}</small>}
    </div>
  );
}
