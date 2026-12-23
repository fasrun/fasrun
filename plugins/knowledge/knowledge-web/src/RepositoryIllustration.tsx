import { ProviderLogo } from '@fasrun/ui';
import { platforms } from './repository-address.js';

export function RepositoryIllustration() {
  return (
    <div className="repo-illustration" aria-hidden="true">
      {platforms.map((platform) => (
        <span key={platform} className={platform}>
          <ProviderLogo platform={platform} />
        </span>
      ))}
    </div>
  );
}
