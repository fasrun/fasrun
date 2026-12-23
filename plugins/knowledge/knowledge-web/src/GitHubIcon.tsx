export function GitHubIcon() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
    </svg>
  );
}

import { platforms } from './repository-address.js';
export function PlatformIcon({ platform }: { platform: (typeof platforms)[number] }) {
  switch (platform) {
    case 'github':
      return <GitHubIcon />;
    case 'gitlab':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M22.65 14.39 12 22.13 1.35 14.39a.84.84 0 0 1-.3-.94l1.22-3.78 2.44-7.51A.42.42 0 0 1 4.82 2a.43.43 0 0 1 .58 0 .42.42 0 0 1 .11.18l2.44 7.49h8.1l2.44-7.51A.42.42 0 0 1 18.6 2a.43.43 0 0 1 .58 0 .42.42 0 0 1 .11.18l2.44 7.51L23 13.45a.84.84 0 0 1-.35.94Z" />
        </svg>
      );
    case 'gitee':
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2C6.477 2 2 6.477 2 12s4.477 10 10 10 10-4.477 10-10S17.523 2 12 2Zm5.11 9.09h-5.86a.56.56 0 0 0-.56.56v1.4c0 .31.25.56.56.56h3.48c-.31 1.4-1.52 2.26-2.99 2.26H8.6a.56.56 0 0 1-.56-.56v-4.2c0-1.56 1.26-2.82 2.82-2.82h6.25a.56.56 0 0 0 .56-.56V6.33a.56.56 0 0 0-.56-.56h-6.25C7.95 5.77 5.6 8.12 5.6 11.03v5.66c0 .85.69 1.54 1.54 1.54h4.76c3.27 0 5.77-2.46 5.77-5.73v-.85a.56.56 0 0 0-.56-.56Z" />
        </svg>
      );
    case 'custom':
      return (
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
          <circle cx="18" cy="18" r="3" />
          <circle cx="6" cy="6" r="3" />
          <circle cx="18" cy="6" r="3" />
          <path d="M6 9v6a3 3 0 0 0 3 3h6" />
          <path d="M18 9v6" />
        </svg>
      );
  }
}
export function RepositoryIllustration() {
  return (
    <div className="repo-illustration" aria-hidden="true">
      {platforms.map((platform) => (
        <span key={platform} className={platform}>
          <PlatformIcon platform={platform} />
        </span>
      ))}
    </div>
  );
}
