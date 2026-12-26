import { WORK_STATUS_META } from '@fasrun/ui';
import type { Row } from './work-list-row.js';

type Format = 'csv' | 'json' | 'md';
function clean(text: string) {
  return text
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*/gi, '[REDACTED]')
    .replace(
      /\b(?:password|passwd|api[_-]?key|secret|access[_-]?token|refresh[_-]?token|token|authorization|cookie|credential)\b["']?\s*[:=].*/gi,
      '[REDACTED]',
    )
    .replace(/\b(?:Bearer\s+\S+|(?:sk-|gh[pousr]_|github_pat_|AKIA)[\w-]{8,})/gi, '[REDACTED]')
    .replace(/(https?:\/\/)[^/\s]+@/gi, '$1[REDACTED]@')
    .replace(/[\p{Cc}\p{Cf}]/gu, ' ')
    .trim();
}
function csvCell(value: string) {
  const safe = /^[=+\-@＝＋－＠]/u.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}
function markdown(text: string) {
  return text.replace(/[\\*_[\]<>#|!~`]/g, '\\$&');
}

// Only export list fields. Never include the raw work, run, authorization, or source payload.
export function workExport(rows: readonly Row[], format: Format) {
  const records = rows.map(({ work, run, stage, check, cost, cents }) => {
    const mode = run?.callMode ?? work.callMode;
    return {
      编号: clean(work.key),
      标题: clean(work.title),
      仓库: clean(work.repository),
      来源: clean(work.sourceChannel),
      状态: WORK_STATUS_META[work.status].label,
      阶段: stage,
      检查: check,
      调用方式: mode === 'personal_subscription' ? '个人订阅' : mode === 'team_api' ? '团队 API' : '—',
      成本: mode === 'team_api' && cents !== undefined ? cost : '—',
      发起人: clean(work.triggerMemberName),
      更新时间: clean(work.updatedAt ?? ''),
    };
  });
  if (format === 'json') return JSON.stringify(records, null, 2);
  if (format === 'md') {
    const groups = new Map<string, string[]>();
    for (const record of records) {
      const list = groups.get(record.状态) ?? [];
      list.push(
        '- ' +
          [record.编号, record.标题, record.仓库, record.发起人, record.阶段, record.检查].map(markdown).join(' · '),
      );
      groups.set(record.状态, list);
    }
    return [
      '# 工作周报摘要',
      '共 ' + records.length + ' 项',
      ...Array.from(groups, ([name, list]) => '## ' + name + '（' + list.length + '）\n\n' + list.join('\n')),
    ].join('\n\n');
  }
  return (
    '\uFEFF' +
    [Object.keys(records[0] ?? {}), ...records.map((r) => Object.values(r))]
      .map((row) => row.map(csvCell).join(','))
      .join('\r\n')
  );
}
export function downloadWorks(rows: readonly Row[], format: Format) {
  const type = { csv: 'text/csv', json: 'application/json', md: 'text/markdown' }[format];
  const url = URL.createObjectURL(new Blob([workExport(rows, format)], { type: type + ';charset=utf-8' }));
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = 'works-' + new Date().toISOString().slice(0, 10) + '.' + format;
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
