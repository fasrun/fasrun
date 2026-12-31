import { PluginBoundary } from '@fasrun/ui';
import type { FrontendPluginManifest, FrontendExtension, FrontendRuntimeContext } from '@fasrun/frontend-plugin-api';
import type { ReactNode } from 'react';

// Invoke the renderer as a descendant so even synchronous errors before JSX are caught.
function PluginContent({ render }: { render: () => ReactNode }) {
  return render();
}

export function protectExtensions(manifest: FrontendPluginManifest): FrontendPluginManifest {
  const extensions = manifest.extensions.map((ext): FrontendExtension => {
    const wrap = (render: () => ReactNode) => (
      <PluginBoundary key={ext.id} pluginId={manifest.id} pluginName={manifest.displayName}>
        <PluginContent render={render} />
      </PluginBoundary>
    );
    switch (ext.kind) {
      case 'nav_item':
        return {
          ...ext,
          group: 'extensions',
          semanticGroup: '扩展',
          // Navigation badges execute outside the plugin subtree. A faulty badge must not break the sidebar.
          badgeCount: (ctx) => {
            try {
              const count = ext.badgeCount?.(ctx);
              return Number.isFinite(count) ? count : undefined;
            } catch {
              return undefined;
            }
          },
        };
      case 'detail_tab':
        return { ...ext, render: (ctx, id) => wrap(() => ext.render(ctx, id)) };
      case 'page':
      case 'workbench_card':
        return { ...ext, render: (ctx: FrontendRuntimeContext) => wrap(() => ext.render(ctx)) };
    }
  });
  return { ...manifest, extensions };
}
