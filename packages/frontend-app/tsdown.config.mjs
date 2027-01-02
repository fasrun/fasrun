import { defineConfig } from 'tsdown';
// Keep the import for Rsbuild to scope class names in the consuming web bundle.
export default defineConfig({
  // The portal server consumes the CSP builder without loading browser CSS.
  entry: ['src/index.ts', 'src/csp.ts'],
  deps: { neverBundle: [/\.module\.css$/] },
  copy: [{ from: 'src/**/*.module.css', to: 'dist', flatten: false }],
});
