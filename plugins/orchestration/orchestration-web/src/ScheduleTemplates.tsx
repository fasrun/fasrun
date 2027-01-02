import { Button } from '@fasrun/ui';
import { BUILTIN_SCHEDULE_RULE_TEMPLATES } from '@fasrun/plugin-orchestration-common';
export type ScheduleTemplate = (typeof BUILTIN_SCHEDULE_RULE_TEMPLATES)[number];

export function ScheduleTemplates({
  choose,
  selected,
  disabled,
}: {
  choose: (template: ScheduleTemplate) => void;
  selected?: ScheduleTemplate | undefined;
  disabled: boolean;
}) {
  return (
    <div className="pw-templates" role="group" aria-label="定时任务预设模板">
      {BUILTIN_SCHEDULE_RULE_TEMPLATES.map((item) => (
        <Button
          variant="rimless"
          embedded
          key={item.templateKey}
          type="button"
          aria-pressed={selected === item}
          disabled={disabled}
          onClick={() => choose(item)}
        >
          <span>{item.name}</span>
          <code>{item.cronExpr}</code>
        </Button>
      ))}
    </div>
  );
}
