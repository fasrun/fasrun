import { useRef } from 'react';
import { Button, FasrunBrandMark } from '@fasrun/ui';

interface ScopeLogoFieldProps {
  label: '团队' | '组织';
  logo: string | null;
  busy: boolean;
  onChange: (file: File | null) => Promise<void>;
}

export function ScopeLogoField({ label, logo, busy, onChange }: ScopeLogoFieldProps) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <div>{label} Logo</div>
      <div className="team-info-logo">
        {logo ? (
          <img alt={label + ' Logo'} src={'data:image/png;base64,' + logo} />
        ) : (
          <>
            <FasrunBrandMark />
            Fasrun
          </>
        )}
      </div>
      <input
        hidden
        ref={picker}
        type="file"
        accept="image/png"
        aria-label={'上传' + label + ' Logo'}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void onChange(file);
        }}
      />
      <div className="team-logo-actions">
        <Button size="sm" disabled={busy} onClick={() => picker.current?.click()}>
          点击更换
        </Button>
        {logo && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => void onChange(null)}>
            恢复默认
          </Button>
        )}
      </div>
      <p>
        建议上传 {label === '团队' ? '64 × 64 或 120 × 40' : '200 × 52'} 像素、背景透明的 PNG 图片，大小不超过 128 KB。
      </p>
    </>
  );
}
