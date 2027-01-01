// drizzle-kit configuration of the workflow plugin: only its own schema, migrations in migrations/ (SF-1 D-7).
export default {
  dialect: 'postgresql',
  schema: './src/infrastructure/schema/index.ts',
  out: './migrations',
  schemaFilter: ['workflow'],
};
