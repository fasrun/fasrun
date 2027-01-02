export const AVATAR_CSS = `
.fr-avatar,.fr-avatar-rest{border-radius:50%}
:is(.fr-avatar,.fr-avatar-rest)[data-shape=square]{border-radius:var(--fasrun-radius)}
.fr-avatar{font-size:var(--fr-avatar-font);color:var(--fr-avatar-ink);background-color:var(--fr-avatar-fill)}
.fr-avatar[data-initials]::before{content:attr(data-initials)}
.fr-avatar[data-member]{box-shadow:var(--fasrun-shadow-xs)}
.fr-avatar-rest[data-size=default]{font-size:var(--fasrun-font-size-lg)}
.fr-avatar-dot{background-color:var(--fr-avatar-dot-fill)}

.fr-avatar,.fr-avatar-rest{position:relative;display:inline-grid;place-items:center;vertical-align:middle;flex:none;box-sizing:border-box;padding:0;border:0;line-height:1;font-weight:400;font-family:inherit;letter-spacing:0;white-space:nowrap;isolation:isolate}
.fr-avatar img,.fr-avatar::after{border-radius:inherit}
.fr-avatar img{width:100%;height:100%;transition:opacity .15s}
.fr-avatar[aria-busy=true]{background:linear-gradient(105deg,var(--fasrun-bg-subtle),var(--fasrun-border-default),var(--fasrun-bg-subtle));background-size:200% 100%;animation:fr-avatar-load 1.2s infinite linear}
@keyframes fr-avatar-load{to{background-position:200% 0}}
@media(prefers-reduced-motion:reduce){.fr-avatar[aria-busy=true]{animation:none}}
.fr-avatar[data-shadow]::after{content:"";position:absolute;inset:0;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--fasrun-color-text-primary) 10%,transparent);pointer-events:none}
.fr-avatar-dot,.fr-avatar[data-bordered],.fr-avatar-rest[data-bordered]{box-shadow:0 0 0 1px var(--fasrun-bg-surface)}
.fr-avatar-dot{position:absolute;inset-inline-end:0;bottom:0;border-radius:50%;width:28%;aspect-ratio:1}
button.fr-avatar{cursor:pointer}
button.fr-avatar:focus-visible{outline:2px solid var(--fasrun-border-focus);outline-offset:2px}
.fr-avatar-stack{display:inline-flex;vertical-align:middle;align-items:center}
.fr-avatar-stack>*+*{margin-inline-start:-4px}
.fr-avatar-stack>:is(:hover,:focus-within){position:relative;z-index:1}
.fr-avatar-rest{aspect-ratio:1;background:var(--fasrun-bg-subtle);color:var(--fasrun-color-text-secondary);font-size:var(--fasrun-font-size-xs)}
[data-user-avatar],.fr-avatar-group{--fr-avatar-muted:var(--fasrun-border-default);--fr-avatar-hover:var(--fasrun-border-strong);--fr-avatar-active:var(--fasrun-border-control)}
[data-user-avatar][data-placeholder]{background:linear-gradient(110deg,var(--fasrun-bg-subtle),var(--fr-avatar-muted))}
.fr-avatar-identity,.fr-avatar-group{display:inline-flex;align-items:center;vertical-align:middle}
.fr-avatar-identity{gap:10px;max-width:100%;text-align:start}
.fr-avatar-identity>span:last-child{display:grid;gap:2px;min-width:0}
.fr-avatar-identity :is(strong,small){overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.fr-avatar-identity strong{font-size:14px;font-weight:500}
.fr-avatar-identity small{font-size:12px;color:var(--fasrun-color-text-muted)}
.fr-avatar-group>*{position:relative;border-radius:50%;box-shadow:0 0 0 1px var(--fasrun-color-surface)}
.fr-avatar-group>*+*{margin-inline-start:-4px}
.fr-avatar-overflow{display:inline-flex}
.fr-avatar-group button,.fr-avatar-overflow>[role=img]{display:inline-grid;place-items:center;box-sizing:border-box;padding:0;border:0;width:24px;height:24px;border-radius:50%;background:var(--fr-avatar-muted);color:var(--fasrun-color-text-primary);font:inherit;font-size:12px;line-height:1}
.fr-avatar-group button{cursor:pointer}
.fr-avatar-overflow:hover>:first-child{background:var(--fr-avatar-hover)}
.fr-avatar-overflow:active>:first-child{background:var(--fr-avatar-active)}
.fr-avatar-group button[aria-pressed=true]{background:var(--fasrun-color-primary-weak);color:var(--fasrun-color-primary);outline:2px solid currentColor}
.fr-avatar-group .fr-avatar-add{background:var(--fasrun-color-primary);color:var(--fasrun-color-text-inverse)}
.fr-avatar-group .fr-avatar-add:hover{background:var(--fasrun-color-primary-hover);color:var(--fasrun-color-primary-hover-text)}
.fr-avatar-group .fr-avatar-add:active{background:var(--fasrun-color-primary-active)}
.fr-avatar-group :focus-visible{outline:2px solid var(--fasrun-color-primary);outline-offset:2px}
.fr-avatar-overflow:is(:hover,:focus-within){z-index:1}
.fr-tooltip.fr-avatar-menu{background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);border:1px solid var(--fasrun-border-subtle);border-radius:var(--fasrun-radius-md);font:var(--fasrun-type-body)}
.fr-tooltip.fr-avatar-menu[data-side=bottom]::before{box-shadow:-1px -1px var(--fasrun-border-subtle)}
.fr-tooltip.fr-avatar-menu[data-side=top]::before{box-shadow:1px 1px var(--fasrun-border-subtle)}
.fr-avatar-menu .fr-tooltip-inner{padding:var(--fasrun-space-2) var(--fasrun-space-3);max-height:min(280px,var(--fr-floating-height,280px))}
.fr-avatar-member{display:flex;align-items:center;gap:var(--fasrun-space-1);padding:var(--fasrun-space-2);overflow-wrap:anywhere}
.fr-avatar-overflow>:first-child:is(:hover,:focus-visible,[aria-describedby]),.fr-avatar-rest:is(:hover,:focus-visible,[aria-describedby]){background:var(--fasrun-color-primary-weak);color:var(--fasrun-color-primary);outline:2px solid currentColor;outline-offset:0}
`;
