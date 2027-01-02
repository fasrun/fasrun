import { Button, Dialog, X } from '@fasrun/ui';

export function TeamAccessDialog({ close }: { close: () => void }) {
  return (
    <Dialog title="解锁更多高级功能" size="large" layout="panel" onClose={close}>
      <div className="team-access">
        <Button variant="ghost" iconOnly className="fr-dialog-close" aria-label="关闭授权提示" onClick={close}>
          <X size={20} />
        </Button>
        <svg aria-hidden="true" viewBox="0 0 270 350" fill="none">
          <path
            d="M0 54 128 -10 270 58M0 122 128 58 270 126M0 190 128 126 270 194M0 258 128 194 270 262M0 326 128 262 270 330"
            stroke="var(--fasrun-brand-100)"
            strokeWidth="28"
          />
          <path
            d="m88 255 50-26 51 26v32l-51 26-50-26z"
            fill="var(--fasrun-bg-surface)"
            stroke="var(--fasrun-brand-200)"
          />
          <path d="m88 255 50-26 51 26-51 26z" fill="var(--fasrun-brand-400)" />
          <path
            d="m88 255-17 17 50 26 17-17 18 17 50-26-17-17-51 26z"
            fill="var(--fasrun-bg-surface)"
            stroke="var(--fasrun-brand-100)"
          />
          <path d="M132 151q0 72-25 102l31 15 32-15q-25-27-25-102" fill="var(--fasrun-brand-300)" />
          <path d="m120 117-19 19v35l23-16m33-38 19 19v35l-23-16" fill="var(--fasrun-color-primary)" />
          <path
            d="M138 54q-46 55-12 107h24q34-52-12-107"
            fill="var(--fasrun-bg-surface)"
            stroke="var(--fasrun-brand-200)"
          />
          <path d="M138 54q-9 10-17 29h34q-7-18-17-29" fill="var(--fasrun-brand-300)" />
          <circle cx="138" cy="111" r="11" fill="var(--fasrun-color-primary)" />
          <path d="m134 117 3-12h8l-1 3h-5l-.5 2h4l-1 2.5h-4l-1 4.5" fill="var(--fasrun-bg-surface)" />
          <path
            d="M138 147v24M65 206l-9 9m147-74 14-9m-11 76 12 12M79 121l9 8"
            stroke="var(--fasrun-chart-2)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <g fill="var(--fasrun-bg-surface)" stroke="var(--fasrun-brand-200)">
            <rect x="78" y="171" width="32" height="32" rx="4" transform="rotate(16 78 171)" />
            <rect x="166" y="183" width="32" height="32" rx="4" transform="rotate(-14 166 183)" />
          </g>
          <path d="m82 183 15 5m-17 3 10 3m87-4 15-4m-13 11 8-2" stroke="var(--fasrun-brand-200)" strokeWidth="4" />
        </svg>
        <div>
          <h2>解锁更多高级功能</h2>
          <p>当前账号尚未获得新建团队的授权。</p>
          <p>请联系组织管理员确认权限。如需升级，请联系产品顾问。</p>
        </div>
      </div>
    </Dialog>
  );
}
