import type { ComponentProps } from 'react';

export function PullRequestLink({ children, ...props }: ComponentProps<'a'>) {
  return (
    <a
      target="_blank"
      rel="noreferrer"
      {...props}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        color: 'var(--fasrun-color-success-text)',
        whiteSpace: 'nowrap',
        ...props.style,
      }}
    >
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
        <path
          fillRule="evenodd"
          d="M4.5 6.12a2.25 2.25 0 1 0-1.5 0v4.01a2.25 2.25 0 1 0 1.5 0zM3.75 4.75a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5zm0 8.25a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5zm9.25-2.87V6a2.75 2.75 0 0 0-2.75-2.75H9V1.5L6 4l3 2.5V4.75h1.25A1.25 1.25 0 0 1 11.5 6v4.13a2.25 2.25 0 1 0 1.5 0zM12.25 13a.75.75 0 1 1 0-1.5.75.75 0 0 1 0 1.5z"
        />
      </svg>
      <span>{children}</span>
    </a>
  );
}
