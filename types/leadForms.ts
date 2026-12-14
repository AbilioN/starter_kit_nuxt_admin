/** Lead forms on the tenant's own website (root docs/35). */

export type LeadFormTextKey = 'title' | 'intro' | 'submit_label' | 'success_message' | 'consent_label' | 'privacy_url';

export const LEAD_FORM_TEXT_KEYS: LeadFormTextKey[] = ['title', 'intro', 'submit_label', 'success_message', 'consent_label', 'privacy_url'];

export type LeadFormTexts = Record<LeadFormTextKey, string | null>;

export const BUILT_IN_FIELDS = ['name', 'email', 'phone', 'organization', 'message'] as const;

/** `name`, `email`… or `deals.cf_<n>` / `contacts.cf_<n>`. */
export interface LeadFormField {
  key: string;
  required: boolean;
  label: string | null;
}

export interface LeadForm {
  id: string;
  name: string;
  locale: string;
  is_active: boolean;
  pipeline: { id: string; name: string; is_active: boolean } | null;
  assigned_admin: { id: string; name: string; is_active: boolean } | null;
  notify_by_email: boolean;
  fields: LeadFormField[];
  texts: LeadFormTexts;
  redirect_url: string | null;
  public_key: string;
  urls: { page: string; embed_script: string; submit: string };
  submissions_count: number;
  last_submission_at: string | null;
}

export interface LeadFormFieldOption {
  key: string;
  type: string;
  label: string;
  host?: 'deals' | 'contacts';
  options?: { value: string; label: string }[];
}

export interface LeadFormOptions {
  fields: { built_in: LeadFormFieldOption[]; custom: LeadFormFieldOption[] };
  locales: string[];
  default_locale: string;
  default_texts: Record<string, LeadFormTexts>;
}

export interface LeadFormDraft {
  name: string;
  locale: string;
  is_active: boolean;
  pipeline_id: string | null;
  assigned_admin_id: string | null;
  notify_by_email: boolean;
  fields: LeadFormField[];
  texts: LeadFormTexts;
  redirect_url: string | null;
}

/** Where a deal came from, on the deal page. */
export interface DealLead {
  form_id: string;
  form_name: string | null;
  page_url: string | null;
  utm: Record<string, string> | null;
  consent_text: string | null;
  submitted_at: string | null;
}

/** Another contact that may be the same person. */
export interface PossibleDuplicate {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  matched_on: 'email' | 'phone';
}

export const emptyTexts = (): LeadFormTexts => ({
  title: null, intro: null, submit_label: null, success_message: null, consent_label: null, privacy_url: null,
});

export const emptyLeadForm = (locale: string): LeadFormDraft => ({
  name: '',
  locale,
  is_active: true,
  pipeline_id: null,
  assigned_admin_id: null,
  notify_by_email: true,
  fields: [
    { key: 'name', required: true, label: null },
    { key: 'email', required: true, label: null },
    { key: 'phone', required: false, label: null },
    { key: 'message', required: false, label: null },
  ],
  texts: emptyTexts(),
  redirect_url: null,
});
