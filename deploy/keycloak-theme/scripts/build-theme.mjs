#!/usr/bin/env node
// Builds the Keycloak 26 Fasrun A0 login & device-auth theme directory from @fasrun/ui design tokens (SF-7 T002, D-2).
import { buildKeycloakTheme, DEFAULT_THEME_OUTPUT_DIR } from '../src/theme-builder.mjs';

const result = buildKeycloakTheme({ outputDir: DEFAULT_THEME_OUTPUT_DIR, write: true });
process.stdout.write(
  `Built Keycloak theme "${result.themeName}" (${Object.keys(result.files).length} files) into ${DEFAULT_THEME_OUTPUT_DIR}\n`,
);
