import type { ReactNode, CSSProperties } from 'react';
type Space = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '8';
export interface BoxProps {
  children?: ReactNode;
  gap?: Space;
  padding?: Exclude<Space, '8'>;
  surface?: 'transparent' | 'canvas' | 'surface' | 'subtle' | 'raised';
  radius?: 'none' | 'control' | 'card' | 'overlay';
  border?: boolean;
}
export interface FlexProps extends BoxProps {
  align?: 'start' | 'center' | 'end' | 'baseline' | 'stretch';
  justify?: 'start' | 'center' | 'end' | 'space-between' | 'space-around' | 'space-evenly';
  wrap?: boolean;
}
export interface GridProps extends BoxProps {
  columns?: number;
  minItemWidth?: number;
}
function layout(
  { gap = '0', padding = '0', surface = 'transparent', radius = 'none', border, children }: BoxProps,
  kind: string,
  geometry?: CSSProperties,
) {
  return (
    <div
      className={
        'fr-layout fr-' +
        kind +
        ' fr-gap-' +
        gap +
        ' fr-pad-' +
        padding +
        ' fr-surface-' +
        surface +
        ' fr-radius-' +
        radius +
        (border ? ' fr-bordered' : '')
      }
      style={geometry}
    >
      {children}
    </div>
  );
}
export function Box(props: BoxProps) {
  return layout(props, 'box');
}
function flex(props: FlexProps, kind: string) {
  return layout(props, kind, {
    alignItems: props.align,
    justifyContent: props.justify,
    flexWrap: props.wrap ? 'wrap' : 'nowrap',
  });
}
export function Stack(props: FlexProps) {
  return flex(props, 'stack');
}
export function Inline(props: FlexProps) {
  return flex({ align: 'center', ...props }, 'inline');
}
export function Grid({ columns = 1, minItemWidth, ...props }: GridProps) {
  const count = Number.isInteger(columns) && columns > 0 ? columns : 1;
  return layout(
    props,
    'grid',
    minItemWidth && Number.isFinite(minItemWidth) && minItemWidth > 0
      ? ({ '--fr-grid-min': minItemWidth } as CSSProperties)
      : { gridTemplateColumns: 'repeat(' + count + ', minmax(0, 1fr))' },
  );
}
