import { Button, Textarea, Input } from '@fasrun/ui';
import { useState } from 'react';
import type { SpecScenarioItem } from './types.js';
const steps = ['GIVEN', 'WHEN', 'THEN'];
export function initialScene(scene?: SpecScenarioItem) {
  return (
    scene?.body ||
    ['- GIVEN ' + (scene?.given ?? ''), '- WHEN ' + (scene?.when ?? ''), '- THEN ' + (scene?.then ?? '')].join('\n')
  );
}
function clauses(body: string) {
  return body.split('\n').map((line, index) => {
    const match = /^(\s*(?:[-*]\s*)?\*{0,2}(GIVEN|WHEN|THEN|AND)\b\*{0,2}[：:]?[ \t]*)(.*)$/i.exec(line);
    return { index, keyword: match?.[2]?.toUpperCase() ?? '', prefix: match?.[1], value: match?.[3] ?? line };
  });
}
export function inspectScene(body: string) {
  const all = clauses(body).filter((c) => c.keyword);
  const sequence = all.filter((c) => c.keyword !== 'AND').map((c) => c.keyword);
  let result = false;
  const vague = all.some((c) => {
    if (c.keyword !== 'AND') result = c.keyword === 'THEN';
    return result && /合理|尽快|良好|适当|正常|及时|友好|高效|快速/.test(c.value);
  });
  return {
    vague,
    complete:
      all[0]?.keyword === 'GIVEN' && all.every((c) => c.value.trim()) && sequence.join(' ') === 'GIVEN WHEN THEN',
  };
}
export function Bdd({ body, index, update }: { body: string; index: number; update: (body: string) => void }) {
  const [raw, setRaw] = useState(false);
  const lines = body.split('\n');
  const rows = clauses(body);
  function rewrite(position: number, count: number, ...replacement: string[]) {
    lines.splice(position, count, ...replacement);
    update(lines.join('\n'));
  }
  return (
    <>
      <Button
        variant="rimless"
        embedded
        type="button"
        className="locate-link"
        aria-pressed={raw}
        onClick={() => setRaw(!raw)}
      >
        {raw ? '切换结构化编辑' : '切换源码模式'}
      </Button>
      {raw ? (
        <Textarea
          embedded
          aria-label={'场景正文 ' + (index + 1)}
          className="textarea field-input mono"
          value={body}
          onChange={(e) => update(e.target.value)}
        />
      ) : (
        <>
          {steps.map((keyword, n) => {
            const start = rows.findIndex((r) => r.keyword === keyword);
            const next = rows.find((r) => r.index > start && steps.indexOf(r.keyword) > n)?.index ?? lines.length;
            const group = start < 0 ? [{ index: -1, keyword, value: '', prefix: '' }] : rows.slice(start, next);
            return (
              <div key={keyword} className="bdd-group">
                {group.map((row) =>
                  row.keyword ? (
                    <div className="bdd-edit-row" key={row.keyword === keyword ? keyword : row.index}>
                      <span className={'bdd-kw ' + row.keyword.toLowerCase()}>{row.keyword}</span>
                      <Input
                        aria-label={row.keyword + ' ' + (index + 1)}
                        name={row.keyword + index}

                        placeholder={
                          row.keyword === 'AND' ? '补充条件' : ['前置条件', '触发动作', '可判定的预期结果'][n]
                        }
                        value={row.value}
                        onChange={(e) =>
                          row.index === -1
                            ? rewrite(next, 0, '- ' + keyword + ' ' + e.target.value)
                            : rewrite(row.index, 1, (row.prefix ?? '').trimEnd() + ' ' + e.target.value)
                        }
                      />
                      {row.keyword === 'AND' && (
                        <Button
                          variant="rimless"
                          embedded
                          className="locate-link"
                          type="button"
                          onClick={() => rewrite(row.index, 1)}
                        >
                          移除 AND
                        </Button>
                      )}
                    </div>
                  ) : null,
                )}
                {start >= 0 && (
                  <Button
                    variant="rimless"
                    embedded
                    type="button"
                    className="locate-link"
                    onClick={() => rewrite(next, 0, '- AND ')}
                  >
                    + 添加 AND
                  </Button>
                )}
              </div>
            );
          })}
          {rows.some((r) => !r.keyword && r.value.trim()) && (
            <small>附加 Markdown 将原样保留，可在源码模式编辑。</small>
          )}
        </>
      )}
    </>
  );
}
