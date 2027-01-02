import { Card, type CardProps } from './components.js';

import type * as UI from './index.js';

type ExportName = keyof typeof UI | `Action.${keyof typeof UI.Action}` | `Avatar.${keyof typeof UI.Avatar}`;

export function SpecimenCard({ title, names, ...props }: CardProps & { names: readonly ExportName[] }) {
  return (
    <Card
      {...props}
      title={
        <span className="ds-sample-heading">
          {title}
          {names.map((name) => (
            <code key={name}>{name}</code>
          ))}
        </span>
      }
    />
  );
}
