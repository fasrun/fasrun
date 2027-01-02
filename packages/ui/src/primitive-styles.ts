export const PRIMITIVE_CSS = `
.fr-page-header,.fr-page-title,.fr-page-actions,.fr-plugin-error>div{display:flex;flex-wrap:wrap;align-items:center;gap:var(--fasrun-space-2)}
.fr-page-header{justify-content:space-between;gap:var(--fasrun-page-header-gap);margin-block-end:var(--fasrun-space-4);overflow-wrap:anywhere}
.fr-page-toolbar{color:var(--fasrun-page-header-text)}
.fr-page-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.fr-page-intro{min-width:0}
.fr-page-header[data-density=compact]{gap:var(--fasrun-space-2);margin-block-end:var(--fasrun-space-2)}
.fr-page-header[data-density=compact] .fr-page-heading{font:var(--fasrun-page-header-compact-font)}
.fr-page-tabs{flex:1 0 100%;min-width:0}
.fr-page-meta{font:var(--fasrun-page-header-meta);color:var(--fasrun-color-text-secondary)}
.fr-page-heading{margin:0;font:var(--fasrun-page-header-font);color:var(--fasrun-page-header-text)}
.fr-page-subtitle,.fr-page-crumb,.fr-empty,.fr-descriptions dt{color:var(--fasrun-color-text-secondary);font:var(--fasrun-type-body)}
.fr-page-subtitle{font:var(--fasrun-page-header-subtitle);margin-block-start:var(--fasrun-space-1)}
.fr-page-crumb{flex-basis:100%}
.fr-empty{display:grid;justify-items:center;gap:var(--fasrun-space-2);padding:var(--fasrun-space-8);text-align:center}
.fr-empty[data-compact=true]{padding:var(--fasrun-space-3)}
.fr-empty-title{font:var(--fasrun-type-label);color:var(--fasrun-color-text-primary)}
.fr-description-wrap{container-type:inline-size}
.fr-descriptions{display:grid;gap:var(--fasrun-space-3);margin:0;overflow-wrap:anywhere}
.fr-descriptions dd{margin:0;display:flex;align-items:center;gap:var(--fasrun-space-1);flex-wrap:wrap;font:var(--fasrun-type-label)}
.fr-descriptions[data-bordered=true]{gap:1px;background:var(--fasrun-border-default);border:1px solid var(--fasrun-border-default);border-radius:var(--fasrun-radius);overflow:hidden}
.fr-descriptions[data-bordered=true]>div{padding:var(--fasrun-space-3);background:var(--fasrun-bg-surface)}
@container(max-width:420px){.fr-descriptions>div{--fr-description-column:1/-1}}
.fr-dropdown,.fr-tooltip-anchor{display:inline-flex;vertical-align:middle}
.fr-dropdown-menu,.fr-tooltip{position:fixed;inset:auto;margin:0;box-sizing:border-box;z-index:var(--fasrun-z-dropdown);font:var(--fasrun-type-body);border-radius:var(--fasrun-radius);box-shadow:var(--fasrun-shadow-overflow);max-height:calc(100dvh - 12px);overflow:auto}
.fr-tooltip{z-index:var(--fr-tooltip-depth,var(--fasrun-z-dropdown));max-width:min(400px,calc(100vw - 12px));overflow:visible;background:var(--fasrun-bg-tooltip);color:var(--fasrun-color-text-inverse);border:0;padding:0;font-size:var(--fasrun-font-size-xs);font-weight:var(--fasrun-font-weight-medium);line-height:var(--fasrun-line-height-xs)}
.fr-tooltip-inner{display:block;box-sizing:border-box;overflow:auto;overflow-wrap:anywhere;max-height:min(500px,calc(100dvh - 12px),var(--fr-floating-height,500px));padding:var(--fasrun-space-1) var(--fasrun-space-2);border-radius:inherit}
.fr-tooltip-description{display:block;opacity:.9;font-weight:var(--fasrun-font-weight-regular)}
.fr-tooltip[data-enterable=false],.fr-tooltip-anchor>button:disabled{pointer-events:none}
.fr-tooltip::before{content:'';position:absolute;width:8px;height:8px;background:inherit;transform:rotate(45deg);pointer-events:none}
.fr-tooltip:is([data-side=top],[data-side=bottom])::before{left:calc(var(--fr-arrow-offset) - 4px)}
.fr-tooltip:is([data-side=left],[data-side=right])::before{top:calc(var(--fr-arrow-offset) - 4px)}
.fr-tooltip[data-side=top]::before{bottom:-4px}
.fr-tooltip[data-side=bottom]::before{top:-4px}
.fr-tooltip[data-side=left]::before{right:-4px}
.fr-tooltip[data-side=right]::before{left:-4px}
.fr-dropdown-menu{min-width:min(144px,90vw);max-width:calc(100vw - 12px);padding:var(--fasrun-space-1);background:var(--fasrun-bg-surface);color:var(--fasrun-color-text-primary);border:1px solid var(--fasrun-border-default)}
.fr-dropdown-menu [role=separator]{display:block;margin-block:var(--fasrun-space-1);border-top:1px solid var(--fasrun-border-default)}
.fr-dropdown-menu>small{display:block;max-width:220px;white-space:normal;padding:var(--fasrun-space-2);font-size:var(--fasrun-font-size-xs);color:var(--fasrun-color-text-secondary);border-top:1px solid var(--fasrun-border-subtle)}
.fr-dropdown-menu button{display:flex;align-items:center;gap:var(--fasrun-space-2);width:100%;padding:var(--fasrun-space-1) var(--fasrun-space-2);min-height:var(--fasrun-control-height);font:inherit;cursor:pointer;border:0;border-radius:var(--fasrun-radius);color:inherit;background:transparent}
.fr-dropdown-menu button:enabled:is(:hover,:focus){background:var(--fasrun-bg-hover)}
.fr-dropdown-menu button:focus-visible,.fr-tooltip-anchor:focus-visible{outline:2px solid var(--fasrun-border-focus);outline-offset:-2px}
.fr-dropdown-menu button[data-danger=true]{color:var(--fasrun-color-danger-text)}
.fr-dropdown-menu button:disabled{cursor:not-allowed;opacity:var(--fasrun-opacity-disabled)}
.fr-plugin-slot{contain:layout style;min-width:0;color:var(--fasrun-color-text-primary);font:var(--fasrun-type-body)}
`;
