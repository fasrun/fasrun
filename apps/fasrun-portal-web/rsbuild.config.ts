import { defineConfig } from '@rsbuild/core';
import { pluginReact } from '@rsbuild/plugin-react';

export default defineConfig({
  plugins: [pluginReact()],
  source: { define: { __FASRUN_STATIC_UI__: 'true' }, entry: { index: './src/web/index.tsx' } },
  html: { title: 'Fasrun 帆驭 Team', template: './src/web/index.html' },
  output: {
    distPath: { root: 'dist/web' },
    overrideBrowserslist: ['chrome >= 100', 'edge >= 100', 'firefox >= 100', 'safari >= 16'],
  },
});
