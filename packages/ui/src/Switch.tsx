import type { ComponentPropsWithRef } from 'react';
import { LoadingIndicator } from './Loading.js';

export interface SwitchProps extends Omit<ComponentPropsWithRef<'input'>, 'type' | 'role' | 'size'> {
  loading?: boolean;
}

export function Switch({ loading = false, disabled, ...input }: SwitchProps) {
  return (
    <span className="fr-switch">
      <input {...input} type="checkbox" role="switch" aria-busy={loading || undefined} disabled={disabled || loading} />
      <span aria-hidden="true">
        <span>{loading && <LoadingIndicator />}</span>
      </span>
    </span>
  );
}
