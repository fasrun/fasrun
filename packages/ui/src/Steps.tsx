import type { CSSProperties, ReactNode } from 'react';
import { Check } from 'lucide-react';
import { useFasrunLocale } from './locale.js';

type StepStatus = 'wait' | 'process' | 'finish';
export interface StepProps {
  key?: string | number;
  title: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  status?: StepStatus;
  disabled?: boolean;
}
export interface StepsProps {
  items: readonly StepProps[];
  current?: number;
  initial?: number;
  status?: StepStatus;
  direction?: 'horizontal' | 'vertical';
  labelPlacement?: 'horizontal' | 'vertical';
  type?: 'default' | 'navigation';
  onChange?: (current: number) => void;
  className?: string;
  style?: CSSProperties;
  'aria-label'?: string;
}
export function Steps({
  items,
  initial = 0,
  current = 0,
  status = 'process',
  direction = 'horizontal',
  labelPlacement = 'horizontal',
  type = 'default',
  onChange,
  className,
  style,
  'aria-label': label,
}: StepsProps) {
  const locale = useFasrunLocale();
  const layout =
    type === 'navigation'
      ? 'navigation'
      : direction === 'vertical'
        ? 'vertical'
        : labelPlacement === 'vertical'
          ? 'below'
          : 'horizontal';
  const states = {
    en: { wait: 'Pending', finish: 'Completed', process: 'In progress' },
    'zh-CN': { wait: '待处理', finish: '已完成', process: '进行中' },
    'zh-TW': { wait: '待處理', finish: '已完成', process: '進行中' },
  }[locale];
  return (
    <ol
      className={['fr-steps', className].filter(Boolean).join(' ')}
      data-layout={layout}
      style={style}
      aria-label={label}
    >
      {items.map((item, i) => {
        const index = initial + i;
        const state = item.status ?? (index === current ? status : index < current ? 'finish' : 'wait');
        const body = (
          <>
            <span className="fr-step-marker" aria-hidden="true">
              {item.icon ??
                (state === 'finish' ? <Check strokeWidth={3} /> : layout === 'navigation' ? <span /> : index + 1)}
            </span>
            <span className="fr-step-title">
              {item.title}
              <span className="fr-step-state"> {states[state]}</span>
            </span>
            {item.description != null && <span className="fr-step-description">{item.description}</span>}
          </>
        );
        return (
          <li key={item.key ?? index} data-status={state} aria-current={index === current ? 'step' : undefined}>
            {onChange ? (
              <button
                type="button"
                disabled={item.disabled}
                onClick={() => {
                  if (current !== index) onChange(index);
                }}
              >
                {body}
              </button>
            ) : (
              <span>{body}</span>
            )}
          </li>
        );
      })}
    </ol>
  );
}
