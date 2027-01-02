import { Avatar, Bell, ProviderLogo } from '@fasrun/ui';
import type { IntegrationProvider } from '@fasrun/plugin-connect-common';

import styles from './PlatformIcon.module.css';

type Provider = IntegrationProvider | 'alert' | 'routeguard' | 'mcp' | 'mcp-disabled';
export function PlatformIcon({ provider, size = 32 }: { provider: Provider; size?: number }) {
  const tone = provider === 'mcp-disabled' ? 'disabled' : provider === 'mcp' || size === 36 ? provider : '';
  return (
    <Avatar
      size={size}
      shape="square"
      decorative
      tooltipProps={false}
      className={[styles['icon'], tone && styles[tone]].filter(Boolean).join(' ')}
      icon={
        provider === 'alert' ? (
          <Bell size={20} />
        ) : provider === 'mcp' || provider === 'mcp-disabled' ? (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="4" y="4" width="16" height="16" rx="2" ry="2" />
            <rect x="9" y="9" width="6" height="6" />
            <line x1="9" y1="1" x2="9" y2="4" />
            <line x1="15" y1="1" x2="15" y2="4" />
            <line x1="9" y1="20" x2="9" y2="23" />
            <line x1="15" y1="20" x2="15" y2="23" />
            <line x1="20" y1="9" x2="23" y2="9" />
            <line x1="20" y1="14" x2="23" y2="14" />
            <line x1="1" y1="9" x2="4" y2="9" />
            <line x1="1" y1="14" x2="4" y2="14" />
          </svg>
        ) : (
          <ProviderLogo platform={provider} size={provider === 'routeguard' ? 28 : 20} />
        )
      }
    />
  );
}
