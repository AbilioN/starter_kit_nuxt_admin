import { ProposalService } from '~/services/ProposalService';
import { ApiError } from '~/infrastructure/http/ApiClient';
import type { CrmPagination } from '~/types/crm';
import type { Proposal, ProposalDraft, ProposalRow, ProposalSettings, ProposalState } from '~/types/proposals';
import { crmErrorMessage } from '~/utils/crm';

/**
 * Proposals (root docs/32 §7). Nothing loads on call: `load()`.
 */

/** Management > Proposals: every proposal the reader can read, filtered and paged by the server. */
export const useProposalList = () => {
  const service = new ProposalService();
  const rows = ref<ProposalRow[]>([]);
  const pagination = ref<CrmPagination | null>(null);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const state = ref<ProposalState | null>(null);
  const q = ref('');
  const page = ref(1);

  const load = async (): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      const result = await service.list({ state: state.value, q: q.value, page: page.value, per_page: 25 });
      rows.value = result.rows;
      pagination.value = result.pagination;
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  return { rows, pagination, loading, error, state, q, page, load };
};

/** One proposal, in the editor. */
export const useProposal = () => {
  const service = new ProposalService();
  const proposal = ref<Proposal | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  /** The code of the last refusal (`date_taken`, `proposal_closed`…). */
  const code = ref<string | null>(null);
  const fieldErrors = ref<Record<string, string[]>>({});
  /** The refusal's `data`: a 409 `draft_exists` names the draft that exists. */
  const errorData = ref<Record<string, unknown> | null>(null);
  const notFound = ref(false);

  const load = async (id: string): Promise<void> => {
    loading.value = true;
    error.value = null;
    notFound.value = false;
    try {
      proposal.value = await service.get(id);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) notFound.value = true;
      else error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  /** Runs one action; its answer, or null when refused (and why, in the refs above). */
  const run = async <T>(action: () => Promise<T>): Promise<T | null> => {
    saving.value = true;
    error.value = null;
    code.value = null;
    fieldErrors.value = {};
    errorData.value = null;
    try {
      return await action();
    } catch (e) {
      error.value = crmErrorMessage(e);
      if (e instanceof ApiError) {
        code.value = e.code;
        fieldErrors.value = (e.errors ?? {}) as Record<string, string[]>;
        errorData.value = e.data && typeof e.data === 'object' ? (e.data as Record<string, unknown>) : null;
        // Changed or closed meanwhile: show what is true now.
        if (e.status === 409 && proposal.value) await load(proposal.value.id).catch(() => undefined);
      }
      return null;
    } finally {
      saving.value = false;
    }
  };

  const replace = async (action: () => Promise<Proposal>): Promise<Proposal | null> => {
    const next = await run(action);
    if (next) proposal.value = next;
    return next;
  };

  return {
    proposal,
    loading,
    saving,
    error,
    code,
    fieldErrors,
    errorData,
    notFound,
    load,
    save: (id: string, draft: ProposalDraft) => replace(() => service.update(id, draft)),
    send: (id: string) => replace(() => service.send(id)),
    withdraw: (id: string) => replace(() => service.withdraw(id)),
    recordAcceptance: (id: string, signer: string, note: string | null) => replace(() => service.recordAcceptance(id, signer, note)),
    /** The new draft; the editor moves to it. */
    newVersion: (id: string) => run(() => service.newVersion(id)),
    preview: (id: string) => run(() => service.preview(id)),
    pdf: (id: string, signed: boolean) => run(() => service.pdf(id, signed)),
  };
};

/** Settings > Proposals. */
export const useProposalSettings = () => {
  const service = new ProposalService();
  const settings = ref<ProposalSettings | null>(null);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  const fieldErrors = ref<Record<string, string[]>>({});

  const load = async (): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      settings.value = await service.settings();
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  const save = async (next: ProposalSettings): Promise<boolean> => {
    saving.value = true;
    error.value = null;
    fieldErrors.value = {};
    try {
      settings.value = await service.saveSettings(next);
      return true;
    } catch (e) {
      error.value = crmErrorMessage(e);
      if (e instanceof ApiError) fieldErrors.value = (e.errors ?? {}) as Record<string, string[]>;
      return false;
    } finally {
      saving.value = false;
    }
  };

  return { settings, loading, saving, error, fieldErrors, load, save };
};
