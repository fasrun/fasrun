import { z } from 'zod';
export function repositoryScope(repo: z.ZodType<string>) {
  const entry = z
    .string()
    .trim()
    .transform((value, ctx) => {
      const wildcard = value.endsWith('/*');
      const result = repo.safeParse(wildcard ? value.slice(0, -1) + 'sample' : value);
      if (!result.success) {
        ctx.addIssue({ code: 'custom', message: 'Invalid repository scope' });
        return z.NEVER;
      }
      return wildcard ? result.data.slice(0, -6) + '*' : result.data;
    });
  return z.preprocess(
    (value) => (typeof value === 'string' ? value.split(/[,\r\n]+/).filter((v) => v.trim()) : value),
    z
      .array(entry)
      .min(1)
      .max(50)
      .transform((values) => [...new Set(values)]),
  );
}
