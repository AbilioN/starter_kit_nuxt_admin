import { ApiClient } from '~/infrastructure/http/ApiClient';
import type { PublicProfile, PublicProfileDraft } from '~/types/portal';

type Envelope<T> = { success: boolean; data: T };

/** The business's entry in the customer platform's directory (root docs/29 §5.6). */
export class PublicProfileRepository {
  private apiClient = new ApiClient();

  get(): Promise<Envelope<PublicProfile>> {
    return this.apiClient.get('/public-profile');
  }

  /** Saving publishes it: the platform gets the new entry, or the removal when unlisted. */
  update(draft: PublicProfileDraft): Promise<Envelope<PublicProfile>> {
    return this.apiClient.put('/public-profile', draft);
  }
}
