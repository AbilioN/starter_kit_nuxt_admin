import { LeadFormRepository } from '~/infrastructure/repositories/LeadFormRepository';
import { LEAD_FORM_TEXT_KEYS, emptyTexts, type LeadForm, type LeadFormDraft, type LeadFormOptions, type LeadFormTexts } from '~/types/leadForms';

const texts = (raw: Partial<LeadFormTexts> | null | undefined): LeadFormTexts => {
  const out = emptyTexts();
  for (const key of LEAD_FORM_TEXT_KEYS) {
    const value = raw?.[key];
    out[key] = typeof value === 'string' && value.trim() !== '' ? value : null;
  }
  return out;
};

/** What the server stores: blanks as null, so a default in the form's language stands in. */
export const draftOf = (form: LeadForm): LeadFormDraft => ({
  name: form.name,
  locale: form.locale,
  is_active: form.is_active,
  pipeline_id: form.pipeline?.id ?? null,
  assigned_admin_id: form.assigned_admin?.id ?? null,
  notify_by_email: form.notify_by_email,
  fields: form.fields.map(f => ({ key: f.key, required: !!f.required, label: f.label ?? null })),
  texts: texts(form.texts),
  redirect_url: form.redirect_url ?? null,
});

const clean = (draft: LeadFormDraft): LeadFormDraft => ({
  ...draft,
  name: draft.name.trim(),
  fields: draft.fields.map(f => ({ key: f.key, required: f.key === 'name' || !!f.required, label: f.label?.trim() ? f.label.trim() : null })),
  texts: texts(draft.texts),
  redirect_url: draft.redirect_url?.trim() ? draft.redirect_url.trim() : null,
});

export class LeadFormService {
  private repository = new LeadFormRepository();

  async list(): Promise<LeadForm[]> {
    return (await this.repository.list()).data ?? [];
  }

  async options(): Promise<LeadFormOptions> {
    return (await this.repository.options()).data;
  }

  async find(id: string): Promise<LeadForm> {
    return (await this.repository.find(id)).data;
  }

  async save(id: string | null, draft: LeadFormDraft): Promise<LeadForm> {
    const body = clean(draft);
    return (id === null ? await this.repository.create(body) : await this.repository.update(id, body)).data;
  }

  async setActive(id: string, isActive: boolean): Promise<LeadForm> {
    return (await this.repository.update(id, { is_active: isActive })).data;
  }

  async regenerateKey(id: string): Promise<LeadForm> {
    return (await this.repository.regenerateKey(id)).data;
  }

  async remove(id: string): Promise<void> {
    await this.repository.remove(id);
  }
}
