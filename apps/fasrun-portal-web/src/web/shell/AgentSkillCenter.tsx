import { PageHeader, Button, Input, Search } from '@fasrun/ui';
import { useState } from 'react';

const categories = ['全部', '研发协作', '规格与知识', '执行与排障', '效率分析'] as const;
type Category = (typeof categories)[number];

const skills: readonly { name: string; category: Exclude<Category, '全部'>; description: string; prompt: string }[] = [
  {
    name: '规格一致性审查',
    category: '规格与知识',
    description: '比对现行规格文档与仓库最新提交，快速标记漂移项。',
    prompt: '请对照现行规格与最新提交，列出不一致的条目、对应代码和修复建议。',
  },
  {
    name: '工作项拆解器',
    category: '研发协作',
    description: '将复杂需求自动拆解为可执行的 SF-* 子任务与验收标准。',
    prompt: '请帮我拆解工作项计划，为每个子任务列出依赖、里程碑和验收标准。',
  },
  {
    name: '执行失败根因分析',
    category: '执行与排障',
    description: '解析执行机日志堆栈与网络策略，输出最小化修复代码。',
    prompt: '请结合执行日志、错误堆栈和网络策略定位失败原因，给出最小修复方案和验证方法。',
  },
  {
    name: '甘特排期助手',
    category: '研发协作',
    description: '依据工作项依赖与优先级自动生成 4 周可视化执行排期。',
    prompt: '请根据工作项依赖和优先级，为当前迭代生成 4 周甘特图并标出关键路径。',
  },
  {
    name: '连接器诊断',
    category: '执行与排障',
    description: '排查 MCP 连接器延迟、鉴权失败与 Webhook 重试异常。',
    prompt: '请检查 MCP 连接器延迟、鉴权失败与 Webhook 重试记录，列出异常和排查步骤。',
  },
  {
    name: '架构变更摘要',
    category: '规格与知识',
    description: '提炼跨仓库 PR 与规格变更，生成面向评审的架构摘要。',
    prompt: '请总结本周各仓库 PR 和规格中的架构变更，列出影响范围和评审重点。',
  },
  {
    name: '每日待办简报',
    category: '效率分析',
    description: '汇总「等你回复」与「出错了」的工作项，生成今日行动清单。',
    prompt: '请按优先级汇总今天需要我回复、执行失败或受阻的工作，列出下一步行动。',
  },
  {
    name: 'PR 评审助手',
    category: '效率分析',
    description: '针对安全、并发与边界条件提供结构化代码评审意见。',
    prompt: '请从安全、并发和边界条件三个方面评审 PR，列出问题位置、严重程度和修改建议。',
  },
];
export const skillCount = skills.length;

export function AgentSkillCenter({ busy, onApply }: { busy: boolean; onApply: (prompt: string) => void }) {
  const [category, setCategory] = useState<Category>('全部');
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const results = skills.filter(
    (skill) =>
      (category === '全部' || skill.category === category) &&
      (skill.name.toLowerCase().includes(term) || skill.description.toLowerCase().includes(term)),
  );
  return (
    <div className="agent-skill-center" data-testid="agent-skill-center">
      <div className="skill-inner">
        <header>
          <div>
            <PageHeader.Title>Fasrun 技能中心</PageHeader.Title>
            <p>选择专业研发技能，一键带入上下文开启高效对话</p>
          </div>
          <label className="field-frame">
            <Search size={14} />
            <Input
              variant="embedded"
              type="search"
              aria-label="搜索技能"
              placeholder="搜索技能..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </header>
        <div className="skill-categories" role="group" aria-label="技能分类">
          {categories.map((name) => (
            <Button
              variant="rimless"
              embedded
              type="button"
              key={name}
              aria-pressed={category === name}
              onClick={() => setCategory(name)}
            >
              {name}
            </Button>
          ))}
        </div>
        <div className="skill-grid">
          {results.map((skill) => (
            <article key={skill.name}>
              <div>
                <h2>{skill.name}</h2>
                <span>{skill.category}</span>
              </div>
              <p>{skill.description}</p>
              <Button
                type="button"
                disabled={busy}
                aria-label={'使用技能 ' + skill.name}
                onClick={() => onApply(skill.prompt)}
              >
                使用技能 →
              </Button>
            </article>
          ))}
        </div>
        {!results.length && <p role="status">未找到匹配的技能</p>}
      </div>
    </div>
  );
}
