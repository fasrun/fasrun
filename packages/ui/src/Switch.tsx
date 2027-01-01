import { Tooltip, type TooltipProps } from './Tooltip.js';
import type { ComponentPropsWithRef } from 'react';
import { LoadingIndicator } from './Loading.js';

export interface SwitchProps extends Omit<ComponentPropsWithRef<'input'>, 'type' | 'role' | 'size'> {
  loading?: boolean;
  tooltipProps?: Omit<TooltipProps, 'children'>;
  onCheckedChange?: (checked: boolean) => void;
}

export function Switch({ loading = false, disabled, tooltipProps, onCheckedChange, onChange, ...input }: SwitchProps) {
  const control = (
    <span className="fr-switch">
      <input
        {...input}
        onChange={(e) => {
          onChange?.(e);
          onCheckedChange?.(e.currentTarget.checked);
        }}
        type="checkbox"
        role="switch"
        aria-busy={loading || undefined}
        disabled={disabled || loading}
      />
      <span aria-hidden="true">
        <span>{loading && <LoadingIndicator />}</span>
      </span>
    </span>
  );
  return tooltipProps ? <Tooltip {...tooltipProps}>{control}</Tooltip> : control;
}
