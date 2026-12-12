/**
 * How this business appears in the customer platform's directory (root
 * docs/29 §5.6). Logo and colour come from the tenant's branding and are
 * read-only here.
 */
export interface PublicProfile {
  listed: boolean;
  name: string;
  /** Free text; usually one of `kind_suggestions`, stored as the raw key. */
  kind: string | null;
  description: string | null;
  city: string | null;
  logo_url: string | null;
  primary_color: string | null;
  kind_suggestions: string[];
  published_at: string | null;
}

export type PublicProfileDraft = Pick<PublicProfile, 'listed' | 'name' | 'kind' | 'description' | 'city'>;

/** The server's limits (PublicProfileController), mirrored so the form says so before a 422. */
export const PUBLIC_PROFILE_LIMITS = { name: 120, kind: 64, description: 2000, city: 120 } as const;
