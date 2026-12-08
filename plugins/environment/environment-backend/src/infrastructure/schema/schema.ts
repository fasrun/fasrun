// PostgreSQL schema owned exclusively by the environment plugin (SF-6 T001, D-1).
import { pgSchema } from 'drizzle-orm/pg-core';

export const environmentSchema = pgSchema('environment');
