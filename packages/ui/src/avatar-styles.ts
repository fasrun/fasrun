export const AVATAR_CSS = `
[data-user-avatar],.fr-avatar-group{--fr-avatar-muted:#dfe1e4;--fr-avatar-hover:#d3d4d6;--fr-avatar-active:#bfc0c2}
[data-theme=dark] :is([data-user-avatar],.fr-avatar-group){--fr-avatar-muted:#393940;--fr-avatar-hover:#494950;--fr-avatar-active:#55555c}
[data-user-avatar][data-placeholder]{background:linear-gradient(110deg,var(--fasrun-bg-subtle),var(--fr-avatar-muted))}
.fr-avatar-identity,.fr-avatar-group{display:inline-flex;align-items:center;vertical-align:middle}
.fr-avatar-identity{gap:10px;max-width:100%;text-align:start}
.fr-avatar-identity>span:last-child{display:grid;gap:2px;min-width:0}
.fr-avatar-identity :is(strong,small){overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fr-avatar-identity strong{font-size:14px;font-weight:500}
.fr-avatar-identity small{font-size:12px;color:var(--fasrun-color-text-muted)}
.fr-avatar-group>*{position:relative;border-radius:50%;box-shadow:0 0 0 1px var(--fasrun-color-surface)!important}
.fr-avatar-group>*+*{margin-inline-start:-4px}
.fr-avatar-overflow{display:inline-flex}
.fr-avatar-group button,.fr-avatar-overflow>[role=img]{display:inline-grid;place-items:center;box-sizing:border-box;padding:0;border:0;width:24px;height:24px;border-radius:50%;background:var(--fr-avatar-muted);color:var(--fasrun-color-text-primary);font:inherit;font-size:12px;line-height:1}
.fr-avatar-group button{cursor:pointer}
.fr-avatar-overflow:hover>:first-child{background:var(--fr-avatar-hover)}
.fr-avatar-overflow:active>:first-child{background:var(--fr-avatar-active)}
.fr-avatar-group button[aria-pressed=true]{background:var(--fasrun-brand-50);color:var(--fasrun-brand-500);outline:2px solid currentColor}
.fr-avatar-group .fr-avatar-add{background:#06f;color:white}
.fr-avatar-group .fr-avatar-add:hover{background:#478fff}
.fr-avatar-group .fr-avatar-add:active{background:#0053cc}
.fr-avatar-group :focus-visible{outline:2px solid var(--fasrun-brand-500);outline-offset:2px}
.fr-avatar-overflow:is(:hover,:focus-within){z-index:1}
.fr-avatar-tip{display:none;position:absolute;inset-block-end:calc(100% + 10px);left:50%;transform:translateX(-50%);padding:6px 10px;border-radius:3px;font-size:12px;line-height:18px;white-space:nowrap;background:#4e4e4e;color:white;box-shadow:0 4px 12px #0002;pointer-events:none}
.fr-avatar-tip:after{content:'';position:absolute;top:100%;left:50%;transform:translateX(-50%);border:5px solid transparent;border-top-color:#4e4e4e}
.fr-avatar-overflow:is(:hover,:focus-within) .fr-avatar-tip{display:block}
`;
