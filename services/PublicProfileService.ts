import { PublicProfileRepository } from '~/infrastructure/repositories/PublicProfileRepository';
import type { PublicProfile, PublicProfileDraft } from '~/types/portal';

const blankToNull = (value: string | null | undefined): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed === '' ? null : trimmed;
};

export class PublicProfileService {
  private repository = new PublicProfileRepository();

  async get(): Promise<PublicProfile> {
    const profile = (await this.repository.get()).data;
    return { ...profile, kind_suggestions: profile.kind_suggestions ?? [] };
  }

  /** Sends only what the form edits; an emptied field is cleared, never sent as "". */
  async save(draft: PublicProfileDraft): Promise<PublicProfile> {
    const profile = (await this.repository.update({
      listed: draft.listed,
      name: draft.name.trim(),
      kind: blankToNull(draft.kind),
      description: blankToNull(draft.description),
      city: blankToNull(draft.city),
    })).data;
    return { ...profile, kind_suggestions: profile.kind_suggestions ?? [] };
  }
}
