<script setup lang="ts">
import ProposalLinesEditor from '~/components/proposals/ProposalLinesEditor.vue';
import { EventService } from '~/services/EventService';
import { MenuService } from '~/services/MenuService';
import { PlanService } from '~/services/PlanService';
import { ProposalService } from '~/services/ProposalService';
import type { EventRow } from '~/types/events';
import type { Menu } from '~/types/menus';
import type { Resource } from '~/types/plans';
import { PROPOSAL_LIMITS, type ProposalDraft } from '~/types/proposals';
import { formatDate, formatDateTime, formatMoney } from '~/utils/crm';
import { formatEventDates } from '~/utils/events';
import { isoDay } from '~/utils/payments';
import { proposalSchedule, proposalStateColor, proposalTotals, sameJson } from '~/utils/proposals';

/**
 * One proposal (root docs/32 §7.2). A draft is edited here: its header (the
 * space and dates, with their availability, and the estimated guests), its
 * lines, tax, payment terms with the schedule the client would see, and its
 * terms — the contract text. "Send" asks first and says who gets which
 * e-mail. Once sent it is fixed: "New version", "Withdraw", "Record
 * acceptance", the PDF, and after acceptance the signed PDF and the
 * evidence.
 *
 * Names used by the help corpus: "Preview PDF", "Send", "New version",
 * "Withdraw", "Record acceptance", "Signed PDF", "Acceptance".
 */
definePageMeta({ middleware: ['auth'] });

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const notification = useNotification();
const store = useProposal();
const { proposal, loading, saving, error, code, fieldErrors, errorData, notFound } = store;

const id = computed(() => String(route.params.id));
const editable = computed(() => !!proposal.value && proposal.value.state === 'draft' && proposal.value.can.edit);
const currency = computed(() => proposal.value?.currency ?? 'EUR');
const money = (value: string | null | undefined) => formatMoney(value ?? '0', currency.value, locale.value);

/* ── the draft being edited ──────────────────────────────────────────── */

const blank = (): ProposalDraft => ({
  title: '', valid_until: null, resource_id: null, starts_on: null, ends_on: null, guests_estimate: null,
  tax_rate: null, payment_terms: { deposit_percent: 30, deposit_due_days: 7, instalments: 0, balance_due_days_before: 30 }, terms: '', lines: [],
});
const draft = reactive<ProposalDraft>(blank());
const reset = () => {
  if (proposal.value) Object.assign(draft, JSON.parse(JSON.stringify(ProposalService.draftOf(proposal.value))) as ProposalDraft);
};

const dirty = computed(() => !!proposal.value && editable.value
  && !sameJson(ProposalService.clean(draft), ProposalService.clean(ProposalService.draftOf(proposal.value))));

const guests = computed<number | null>(() => {
  const n = Number(draft.guests_estimate);
  return draft.guests_estimate === null || String(draft.guests_estimate).trim() === '' || !Number.isFinite(n) ? null : Math.max(0, Math.round(n));
});

const totals = computed(() => proposalTotals(draft.lines, guests.value, draft.tax_rate));

/* ── catalogue for the lines ─────────────────────────────────────────── */

const resources = ref<Resource[]>([]);
const menus = ref<Menu[]>([]);
const catalogue = usePlanCatalogue();
const extras = computed(() => catalogue.types.value.filter(x => x.is_active && x.unit_price !== null && Number(x.unit_price) > 0));

const loadCatalogue = async () => {
  const [r, m] = await Promise.allSettled([new PlanService().listResources(false), new MenuService().list(), catalogue.load()]);
  if (r.status === 'fulfilled') resources.value = r.value.filter(x => x.is_active);
  if (m.status === 'fulfilled') menus.value = m.value.filter(x => x.is_active);
};

const resourceItems = computed(() => [
  { value: null, title: t('proposals.header.noSpace') },
  ...resources.value.map(r => ({ value: r.id, title: r.name })),
]);
const spaceName = computed(() => resources.value.find(r => r.id === draft.resource_id)?.name ?? proposal.value?.resource?.name ?? '');
const datesLabel = computed(() => draft.starts_on ? formatEventDates(`${draft.starts_on}T12:00:00`, `${draft.ends_on || draft.starts_on}T12:00:00`, locale.value) : '');

/* ── the space's availability on those dates ─────────────────────────── */

const availability = ref<{ state: 'free' | 'own' | 'taken'; rows: EventRow[] } | null>(null);
const availabilityLoading = ref(false);
let availabilityRun = 0;

watch(() => [draft.resource_id, draft.starts_on, draft.ends_on, proposal.value?.deal_id] as const, async ([resourceId, from, to, dealId]) => {
  availability.value = null;
  if (!resourceId || !from) return;
  const run = ++availabilityRun;
  availabilityLoading.value = true;
  try {
    // The API wants `to` strictly after `from`: the day after the last one.
    const after = isoDay(1, new Date(`${to || from}T12:00:00`));
    const rows = (await new EventService().list({ resource_id: resourceId, from, to: after }))
      .filter(r => r.state !== 'released');
    if (run !== availabilityRun) return;
    const others = rows.filter(r => !dealId || r.deal?.id !== dealId);
    availability.value = { state: others.length ? 'taken' : rows.length ? 'own' : 'free', rows: others };
  } catch {
    if (run === availabilityRun) availability.value = null;
  } finally {
    if (run === availabilityRun) availabilityLoading.value = false;
  }
}, { immediate: true });

/* ── the schedule the client would see ───────────────────────────────── */

/** The server's when nothing changed since it was saved; the editor's own reckoning otherwise. */
const schedule = computed(() => {
  if (!dirty.value && proposal.value?.schedule?.length) return { source: 'server' as const, lines: proposal.value.schedule };
  const lines = proposalSchedule(totals.value.total, draft.payment_terms, draft.starts_on);
  return {
    source: 'local' as const,
    lines: (lines ?? []).map(line => ({
      description: line.kind === 'instalment'
        ? t('payments.planForm.lines.instalment', { index: line.index, of: line.of })
        : t(`payments.planForm.lines.${line.kind}`),
      amount: line.amount,
      due_on: line.due_on,
    })),
  };
});

/* ── errors by field ─────────────────────────────────────────────────── */

const fieldError = (key: string) => fieldErrors.value[key]?.[0] ?? undefined;
const lineErrors = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {};
  for (const [key, list] of Object.entries(fieldErrors.value)) {
    const m = /^lines\.(\d+)\.(\w+)$/.exec(key);
    if (m && list[0]) out[`${m[1]}.${m[2]}`] = list[0];
  }
  return out;
});

/* ── save, preview ───────────────────────────────────────────────────── */

const save = async (quiet = false): Promise<boolean> => {
  if (!proposal.value || !editable.value) return true;
  if (!dirty.value) return true;
  const saved = await store.save(proposal.value.id, draft);
  if (!saved) return false;
  reset();
  if (!quiet) notification.success(t('proposals.saved'));
  return true;
};

const pdfOpen = ref(false);
const pdfUrl = ref<string | null>(null);
const pdfTitle = ref('');
const pdfName = ref('proposal.pdf');

const showPdf = (blob: Blob | null, title: string, name: string) => {
  if (!blob) return;
  if (pdfUrl.value) URL.revokeObjectURL(pdfUrl.value);
  pdfUrl.value = URL.createObjectURL(blob);
  pdfTitle.value = title;
  pdfName.value = name;
  pdfOpen.value = true;
};

const fileName = (suffix = '') => `${proposal.value?.number ?? 'proposal'}${(proposal.value?.version ?? 1) > 1 ? `-v${proposal.value?.version}` : ''}${suffix}.pdf`;

const preview = async () => {
  if (!proposal.value || !(await save(true))) return;
  showPdf(await store.preview(proposal.value.id), t('proposals.actions.preview'), fileName('-preview'));
};

const openPdf = async (signed: boolean) => {
  if (!proposal.value) return;
  showPdf(await store.pdf(proposal.value.id, signed), signed ? t('proposals.documents.signedPdf') : t('proposals.documents.pdf'), fileName(signed ? '-signed' : ''));
};

/* ── send: asked first, saying who gets what ─────────────────────────── */

const sendOpen = ref(false);
const contact = computed(() => proposal.value?.contact ?? null);

const openSend = async () => {
  if (!proposal.value || !(await save(true))) return;
  error.value = null;
  sendOpen.value = true;
};

/** Who gets which e-mail (docs/32 §4.1): a link if they have an account, an invitation if not, nothing without an e-mail. */
const recipient = computed<'account' | 'invitation' | 'none' | 'unknown'>(() => {
  if (!contact.value) return 'unknown';
  if (contact.value.has_account) return 'account';
  return contact.value.email ? 'invitation' : 'none';
});

const doSend = async () => {
  if (!proposal.value) return;
  const sent = await store.send(proposal.value.id);
  sendOpen.value = false;
  if (sent) {
    reset();
    notification.success(t('proposals.sentNotice'));
  }
};

/* ── after sending ───────────────────────────────────────────────────── */

const withdrawing = ref(false);
const doWithdraw = async () => {
  if (!proposal.value) return;
  const done = await store.withdraw(proposal.value.id);
  withdrawing.value = false;
  if (done) notification.success(t('proposals.withdrawn'));
};

const newVersion = async () => {
  if (!proposal.value) return;
  const created = await store.newVersion(proposal.value.id);
  if (created) {
    notification.success(t('proposals.newVersionCreated', { version: created.version }));
    await router.push(`/proposals/${created.id}`);
    return;
  }
  // One draft per number at a time (docs/32 §11.3): open the one there is.
  const existing = code.value === 'draft_exists' ? errorData.value?.id : null;
  if (existing) {
    error.value = null;
    notification.success(t('proposals.draftExists'));
    await router.push(`/proposals/${String(existing)}`);
  }
};

const accepting = ref(false);
const signer = ref('');
const acceptNote = ref('');

const openAccept = () => {
  signer.value = proposal.value?.contact?.name ?? '';
  acceptNote.value = '';
  error.value = null;
  accepting.value = true;
};

const doAccept = async () => {
  if (!proposal.value || !signer.value.trim()) return;
  const done = await store.recordAcceptance(proposal.value.id, signer.value, acceptNote.value || null);
  if (done) {
    accepting.value = false;
    notification.success(t('proposals.acceptance.recorded'));
  }
};

/* ── loading ─────────────────────────────────────────────────────────── */

const start = async () => {
  await store.load(id.value);
  reset();
};

onMounted(() => {
  start();
  loadCatalogue();
});
watch(id, start);
onBeforeUnmount(() => { if (pdfUrl.value) URL.revokeObjectURL(pdfUrl.value); });
</script>

<template>
  <div class="pb-16">
    <div class="d-flex flex-wrap ga-1 mb-2">
      <v-btn variant="text" prepend-icon="mdi-arrow-left" class="px-1" to="/proposals">{{ t('proposals.list.title') }}</v-btn>
      <v-btn v-if="proposal?.deal" variant="text" prepend-icon="mdi-handshake-outline" class="px-1" :to="`/deals/${proposal.deal.id}`" data-testid="proposal-deal">{{ proposal.deal.title || t('proposals.deal.link') }}</v-btn>
    </div>

    <v-progress-linear v-if="loading && !proposal" indeterminate />
    <v-alert v-if="notFound" type="info" variant="tonal">{{ t('proposals.notFound') }}</v-alert>

    <template v-else-if="proposal">
      <div class="d-flex align-start flex-wrap ga-2 mb-4">
        <div>
          <h1 class="text-h4 font-weight-bold d-flex align-center flex-wrap ga-2" data-testid="proposal-heading">
            {{ proposal.number }}<span v-if="proposal.version > 1" class="text-medium-emphasis text-h5">v{{ proposal.version }}</span>
            <v-chip size="small" variant="tonal" :color="proposalStateColor(proposal.state)" data-testid="proposal-state" :data-state="proposal.state">{{ t(`proposals.states.${proposal.state}`) }}</v-chip>
          </h1>
          <div class="text-body-1 text-medium-emphasis mt-1">
            {{ proposal.contact?.name }}
            <template v-if="proposal.sent_at"> · {{ t('proposals.sentOn', { date: formatDate(proposal.sent_at, locale) }) }}</template>
            <template v-if="proposal.valid_until"> · {{ t('proposals.validUntil', { date: formatDate(proposal.valid_until, locale) }) }}</template>
            <template v-if="proposal.created_by?.name"> · {{ t('proposals.createdBy', { name: proposal.created_by.name }) }}</template>
          </div>
          <div v-if="proposal.reminders?.length" class="text-caption text-medium-emphasis mt-1" data-testid="proposal-reminded" :data-kind="proposal.reminders[0].kind">
            <v-icon size="small" class="mr-1">mdi-bell-ring-outline</v-icon>{{ t('reminders.sentLine', { what: t(`reminders.kinds.${proposal.reminders[0].kind}`), date: formatDate(proposal.reminders[0].sent_at, locale) }) }}
          </div>
        </div>
        <v-spacer />
        <div class="d-flex flex-wrap ga-2">
          <template v-if="editable">
            <v-btn v-if="dirty" color="primary" variant="tonal" prepend-icon="mdi-content-save-outline" :loading="saving" data-testid="proposal-save" @click="save()">{{ t('common.actions.save') }}</v-btn>
            <v-btn variant="outlined" prepend-icon="mdi-file-eye-outline" :loading="saving" data-testid="proposal-preview" @click="preview">{{ t('proposals.actions.preview') }}</v-btn>
            <v-btn v-if="proposal.can.send" color="primary" variant="flat" prepend-icon="mdi-send-outline" :disabled="!draft.lines.length" data-testid="proposal-send" @click="openSend">{{ t('proposals.actions.send') }}</v-btn>
          </template>
          <v-btn v-if="proposal.can.record_acceptance" color="success" variant="flat" prepend-icon="mdi-draw-pen" data-testid="proposal-record-acceptance" @click="openAccept">{{ t('proposals.actions.recordAcceptance') }}</v-btn>
          <v-btn v-if="proposal.can.new_version" variant="outlined" prepend-icon="mdi-file-replace-outline" :loading="saving" data-testid="proposal-new-version" @click="newVersion">{{ t('proposals.actions.newVersion') }}</v-btn>
          <v-btn v-if="proposal.can.withdraw" variant="outlined" color="error" prepend-icon="mdi-file-cancel-outline" data-testid="proposal-withdraw" @click="withdrawing = true">{{ t('proposals.actions.withdraw') }}</v-btn>
        </div>
      </div>

      <v-alert
        v-if="error && !sendOpen && !accepting"
        type="error"
        variant="tonal"
        class="mb-4"
        closable
        data-testid="proposal-error"
        :data-code="code ?? ''"
        @click:close="error = null"
      >{{ error }}</v-alert>
      <v-alert v-if="!editable && proposal.state === 'draft'" type="info" variant="tonal" density="compact" class="mb-4">{{ t('proposals.readOnly') }}</v-alert>
      <v-alert v-if="proposal.state === 'sent'" type="info" variant="tonal" density="compact" class="mb-4" data-testid="proposal-sent-banner">{{ t('proposals.sentBanner') }}</v-alert>
      <v-alert v-if="proposal.state === 'declined'" type="warning" variant="tonal" density="compact" class="mb-4">
        {{ t('proposals.declinedBanner', { date: formatDate(proposal.declined_at, locale) }) }}<span v-if="proposal.decline_reason">: “{{ proposal.decline_reason }}”</span>
      </v-alert>

      <v-row>
        <v-col cols="12" lg="8">
          <!-- Header -->
          <v-card elevation="0" border class="mb-4" data-testid="proposal-header">
            <v-card-text>
              <v-row dense>
                <v-col cols="12" md="8">
                  <v-text-field v-model="draft.title" :label="t('proposals.header.title')" :counter="PROPOSAL_LIMITS.title" :error-messages="fieldError('title')" variant="outlined" density="compact" :disabled="!editable" data-testid="proposal-title" />
                </v-col>
                <v-col cols="12" md="4">
                  <v-text-field
                    :model-value="draft.valid_until ?? ''"
                    :label="t('proposals.header.validUntil')"
                    :error-messages="fieldError('valid_until')"
                    type="date"
                    variant="outlined"
                    density="compact"
                    :disabled="!editable"
                    data-testid="proposal-valid-until"
                    @update:model-value="(v: string) => (draft.valid_until = v || null)"
                  />
                </v-col>
                <v-col cols="12" md="4">
                  <v-select v-model="draft.resource_id" :items="resourceItems" :label="t('proposals.header.space')" :error-messages="fieldError('resource_id')" variant="outlined" density="compact" :disabled="!editable" data-testid="proposal-space" />
                </v-col>
                <v-col cols="6" md="3">
                  <v-text-field
                    :model-value="draft.starts_on ?? ''"
                    :label="t('proposals.header.startsOn')"
                    :error-messages="fieldError('starts_on')"
                    type="date"
                    variant="outlined"
                    density="compact"
                    :disabled="!editable"
                    data-testid="proposal-starts-on"
                    @update:model-value="(v: string) => { draft.starts_on = v || null; if (v && (!draft.ends_on || draft.ends_on < v)) draft.ends_on = v; }"
                  />
                </v-col>
                <v-col cols="6" md="3">
                  <v-text-field
                    :model-value="draft.ends_on ?? ''"
                    :label="t('proposals.header.endsOn')"
                    :error-messages="fieldError('ends_on')"
                    type="date"
                    :min="draft.starts_on ?? undefined"
                    variant="outlined"
                    density="compact"
                    :disabled="!editable"
                    data-testid="proposal-ends-on"
                    @update:model-value="(v: string) => (draft.ends_on = v || null)"
                  />
                </v-col>
                <v-col cols="12" md="2">
                  <v-text-field
                    :model-value="draft.guests_estimate ?? ''"
                    :label="t('proposals.header.guests')"
                    :error-messages="fieldError('guests_estimate')"
                    type="number"
                    min="0"
                    variant="outlined"
                    density="compact"
                    :disabled="!editable"
                    data-testid="proposal-guests"
                    @update:model-value="(v: string) => (draft.guests_estimate = v === '' ? null : Number(v))"
                  />
                </v-col>
              </v-row>
              <div v-if="draft.resource_id && draft.starts_on" class="d-flex align-center flex-wrap ga-2" data-testid="proposal-availability" :data-state="availability?.state ?? 'unknown'">
                <v-progress-circular v-if="availabilityLoading" indeterminate size="16" width="2" />
                <template v-else-if="availability">
                  <v-chip size="small" variant="tonal" :color="availability.state === 'taken' ? 'error' : availability.state === 'own' ? 'info' : 'success'">
                    {{ t(`proposals.availability.${availability.state}`) }}
                  </v-chip>
                  <span v-for="row in availability.rows" :key="row.id" class="text-caption text-medium-emphasis">
                    {{ formatEventDates(row.starts_at, row.ends_at, locale) }} · {{ t(`events.states.${row.state}`) }}<template v-if="row.state === 'held' && row.hold_expires_at"> ({{ t('events.heldUntil', { date: formatDate(row.hold_expires_at, locale) }) }})</template>
                  </span>
                </template>
                <span v-if="proposal.booking" class="text-caption">· <NuxtLink :to="`/events/${proposal.booking.id}`" data-testid="proposal-booking" :data-state="proposal.booking.state">{{ t('proposals.availability.booking') }}</NuxtLink> ({{ t(`events.states.${proposal.booking.state}`) }})</span>
              </div>
            </v-card-text>
          </v-card>

          <!-- Lines -->
          <v-card elevation="0" border class="mb-4">
            <v-card-title class="text-subtitle-1">{{ t('proposals.lines.title') }}</v-card-title>
            <v-card-text>
              <ProposalLinesEditor
                :lines="draft.lines"
                :guests="guests"
                :currency="currency"
                :disabled="!editable"
                :resources="resources"
                :menus="menus"
                :extras="extras"
                :space="{ id: draft.resource_id, dates: datesLabel }"
                :errors="lineErrors"
              />
              <v-alert v-if="fieldError('lines')" type="error" variant="tonal" density="compact" class="mt-2">{{ fieldError('lines') }}</v-alert>
            </v-card-text>
          </v-card>

          <!-- Terms: the contract text -->
          <v-card elevation="0" border class="mb-4">
            <v-card-title class="text-subtitle-1">{{ t('proposals.terms.title') }}</v-card-title>
            <v-card-text>
              <v-textarea
                v-model="draft.terms"
                :hint="t('proposals.terms.hint')"
                persistent-hint
                :error-messages="fieldError('terms')"
                rows="6"
                auto-grow
                variant="outlined"
                density="compact"
                :disabled="!editable"
                data-testid="proposal-terms"
              />
            </v-card-text>
          </v-card>
        </v-col>

        <v-col cols="12" lg="4">
          <!-- Totals -->
          <v-card elevation="0" border class="mb-4" data-testid="proposal-totals">
            <v-card-title class="text-subtitle-1">{{ t('proposals.totals.title') }}</v-card-title>
            <v-card-text>
              <div class="d-flex justify-space-between mb-1"><span>{{ t('proposals.totals.subtotal') }}</span><span data-testid="proposal-subtotal" :data-amount="totals.subtotal">{{ money(totals.subtotal) }}</span></div>
              <div class="d-flex justify-space-between mb-1"><span>{{ t('proposals.totals.discount') }}</span><span data-testid="proposal-discount" :data-amount="totals.discount_total">− {{ money(totals.discount_total) }}</span></div>
              <div class="d-flex align-center justify-space-between ga-2 mb-1">
                <v-text-field
                  :model-value="draft.tax_rate ?? ''"
                  :label="t('proposals.totals.taxRate')"
                  :error-messages="fieldError('tax_rate')"
                  suffix="%"
                  inputmode="decimal"
                  variant="outlined"
                  density="compact"
                  hide-details="auto"
                  style="max-width: 130px"
                  :disabled="!editable"
                  data-testid="proposal-tax-rate"
                  @update:model-value="(v: string) => (draft.tax_rate = v === '' ? null : v)"
                />
                <span data-testid="proposal-tax" :data-amount="totals.tax_total">{{ money(totals.tax_total) }}</span>
              </div>
              <v-divider class="my-2" />
              <div class="d-flex justify-space-between text-h6"><span>{{ t('proposals.totals.total') }}</span><span data-testid="proposal-total" :data-amount="totals.total">{{ money(totals.total) }}</span></div>
            </v-card-text>
          </v-card>

          <!-- Payment terms and the schedule -->
          <v-card elevation="0" border class="mb-4" data-testid="proposal-payment-terms">
            <v-card-title class="text-subtitle-1">{{ t('proposals.paymentTerms.title') }}</v-card-title>
            <v-card-text>
              <v-row dense>
                <v-col cols="6">
                  <v-text-field v-model.number="draft.payment_terms.deposit_percent" :label="t('proposals.paymentTerms.depositPercent')" :error-messages="fieldError('payment_terms.deposit_percent')" type="number" min="0" max="100" suffix="%" variant="outlined" density="compact" :disabled="!editable" data-testid="terms-deposit-percent" />
                </v-col>
                <v-col cols="6">
                  <v-text-field v-model.number="draft.payment_terms.deposit_due_days" :label="t('proposals.paymentTerms.depositDueDays')" :error-messages="fieldError('payment_terms.deposit_due_days')" type="number" min="0" max="60" variant="outlined" density="compact" :disabled="!editable" data-testid="terms-deposit-days" />
                </v-col>
                <v-col cols="6">
                  <v-text-field v-model.number="draft.payment_terms.instalments" :label="t('proposals.paymentTerms.instalments')" :error-messages="fieldError('payment_terms.instalments')" type="number" min="0" max="12" variant="outlined" density="compact" :disabled="!editable" data-testid="terms-instalments" />
                </v-col>
                <v-col cols="6">
                  <v-text-field v-model.number="draft.payment_terms.balance_due_days_before" :label="t('proposals.paymentTerms.balanceDaysBefore')" :error-messages="fieldError('payment_terms.balance_due_days_before')" type="number" min="0" max="365" variant="outlined" density="compact" :disabled="!editable" data-testid="terms-balance-days" />
                </v-col>
              </v-row>
              <div class="text-subtitle-2 mb-1">{{ t('proposals.paymentTerms.schedule') }}</div>
              <v-table v-if="schedule.lines.length" density="compact" data-testid="proposal-schedule" :data-source="schedule.source">
                <tbody>
                  <tr v-for="(line, i) in schedule.lines" :key="i" data-testid="schedule-line" :data-amount="line.amount" :data-due="line.due_on">
                    <td>{{ line.description }}</td>
                    <td>{{ formatDate(line.due_on, locale) }}</td>
                    <td class="text-right">{{ money(line.amount) }}</td>
                  </tr>
                </tbody>
              </v-table>
              <p v-else class="text-body-2 text-medium-emphasis">{{ t('proposals.paymentTerms.noSchedule') }}</p>
              <p class="text-caption text-medium-emphasis mt-2 mb-0">{{ t('proposals.paymentTerms.hint') }}</p>
            </v-card-text>
          </v-card>

          <!-- The documents -->
          <v-card v-if="proposal.files.pdf || proposal.files.signed_pdf" elevation="0" border class="mb-4" data-testid="proposal-documents">
            <v-card-title class="text-subtitle-1">{{ t('proposals.documents.title') }}</v-card-title>
            <v-card-text>
              <div class="d-flex flex-wrap ga-2">
                <v-btn v-if="proposal.files.pdf" size="small" variant="tonal" prepend-icon="mdi-file-pdf-box" data-testid="proposal-pdf" @click="openPdf(false)">{{ t('proposals.documents.pdf') }}</v-btn>
                <v-btn v-if="proposal.files.signed_pdf" size="small" variant="tonal" color="success" prepend-icon="mdi-file-certificate-outline" data-testid="proposal-signed-pdf" @click="openPdf(true)">{{ t('proposals.documents.signedPdf') }}</v-btn>
              </div>
              <p v-if="proposal.pdf_sha256" class="text-caption text-medium-emphasis mt-2 mb-0 text-break">{{ t('proposals.documents.sha', { sha: proposal.pdf_sha256 }) }}</p>
            </v-card-text>
          </v-card>

          <!-- The acceptance: the evidence -->
          <v-card v-if="proposal.acceptance" elevation="0" border class="mb-4" data-testid="proposal-acceptance" :data-via="proposal.acceptance.via">
            <v-card-title class="text-subtitle-1">{{ t('proposals.acceptance.title') }}</v-card-title>
            <v-card-text>
              <dl class="evidence">
                <dt>{{ t('proposals.acceptance.signer') }}</dt><dd data-testid="acceptance-signer">{{ proposal.acceptance.signer_name }}</dd>
                <dt>{{ t('proposals.acceptance.when') }}</dt><dd>{{ formatDateTime(proposal.acceptance.accepted_at ?? proposal.accepted_at, locale) }}</dd>
                <dt>{{ t('proposals.acceptance.via') }}</dt><dd>{{ t(`proposals.acceptance.vias.${proposal.acceptance.via}`) }}<template v-if="proposal.acceptance.recorded_by?.name"> · {{ proposal.acceptance.recorded_by.name }}</template></dd>
                <template v-if="proposal.acceptance.account_email"><dt>{{ t('proposals.acceptance.account') }}</dt><dd>{{ proposal.acceptance.account_email }}</dd></template>
                <template v-if="proposal.acceptance.note"><dt>{{ t('proposals.acceptance.note') }}</dt><dd data-testid="acceptance-note">{{ proposal.acceptance.note }}</dd></template>
                <template v-if="proposal.acceptance.ip"><dt>{{ t('proposals.acceptance.ip') }}</dt><dd>{{ proposal.acceptance.ip }}</dd></template>
                <template v-if="proposal.acceptance.user_agent"><dt>{{ t('proposals.acceptance.userAgent') }}</dt><dd class="text-break">{{ proposal.acceptance.user_agent }}</dd></template>
                <template v-if="proposal.acceptance.document_sha256"><dt>{{ t('proposals.acceptance.document') }}</dt><dd class="text-break text-caption">{{ proposal.acceptance.document_sha256 }}</dd></template>
              </dl>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <!-- Send: who gets what -->
    <v-dialog v-model="sendOpen" max-width="520">
      <v-card data-testid="proposal-send-form" :data-recipient="recipient">
        <v-card-title>{{ t('proposals.send.title') }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-2">
            <template v-if="recipient === 'account'">{{ t('proposals.send.toAccount', { name: contact?.name ?? '', email: contact?.email ?? '' }) }}</template>
            <template v-else-if="recipient === 'invitation'">{{ t('proposals.send.toInvitation', { name: contact?.name ?? '', email: contact?.email ?? '' }) }}</template>
            <template v-else-if="recipient === 'none'">{{ t('proposals.send.noEmail', { name: contact?.name ?? '' }) }}</template>
            <template v-else>{{ t('proposals.send.unknown') }}</template>
          </p>
          <p v-if="draft.resource_id && draft.starts_on" class="text-body-2 mb-2">{{ t('proposals.send.hold', { space: spaceName, dates: datesLabel, date: formatDate(draft.valid_until, locale) }) }}</p>
          <p class="text-body-2 text-medium-emphasis mb-0">{{ t('proposals.send.fixed') }}</p>
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="sendOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" :disabled="recipient === 'none'" data-testid="proposal-send-confirm" @click="doSend">{{ t('proposals.actions.send') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Record acceptance -->
    <v-dialog v-model="accepting" max-width="520">
      <v-card data-testid="proposal-accept-form">
        <v-card-title>{{ t('proposals.acceptance.recordTitle') }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 text-medium-emphasis mb-3">{{ t('proposals.acceptance.recordBody') }}</p>
          <v-text-field v-model="signer" :label="t('proposals.acceptance.signer') + ' *'" :counter="PROPOSAL_LIMITS.signer" :error-messages="fieldError('signer_name')" variant="outlined" density="compact" autofocus data-testid="acceptance-signer-input" />
          <v-textarea v-model="acceptNote" :label="t('proposals.acceptance.note')" :hint="t('proposals.acceptance.noteHint')" persistent-hint :counter="PROPOSAL_LIMITS.note" rows="2" auto-grow variant="outlined" density="compact" data-testid="acceptance-note-input" />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="accepting = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="success" variant="flat" :loading="saving" :disabled="!signer.trim() || signer.length > PROPOSAL_LIMITS.signer || acceptNote.length > PROPOSAL_LIMITS.note" data-testid="acceptance-save" @click="doAccept">{{ t('proposals.actions.recordAcceptance') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Withdraw -->
    <v-dialog v-model="withdrawing" max-width="440">
      <v-card data-testid="proposal-withdraw-form">
        <v-card-title>{{ t('proposals.withdrawTitle') }}</v-card-title>
        <v-card-text>{{ t('proposals.withdrawBody') }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="withdrawing = false">{{ t('payments.keep') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="saving" data-testid="proposal-withdraw-confirm" @click="doWithdraw">{{ t('proposals.actions.withdraw') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- A PDF, shown in the page (no pop-up to be blocked) -->
    <v-dialog v-model="pdfOpen" fullscreen>
      <v-card data-testid="proposal-pdf-viewer">
        <v-toolbar density="compact" color="surface">
          <v-toolbar-title>{{ pdfTitle }}</v-toolbar-title>
          <v-btn v-if="pdfUrl" :href="pdfUrl" :download="pdfName" variant="text" prepend-icon="mdi-download" data-testid="proposal-pdf-download">{{ t('proposals.documents.download') }}</v-btn>
          <v-btn icon="mdi-close" data-testid="proposal-pdf-close" @click="pdfOpen = false" />
        </v-toolbar>
        <iframe v-if="pdfUrl" :src="pdfUrl" class="pdf-frame" :title="pdfTitle" data-testid="proposal-pdf-frame" />
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.evidence {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 4px 12px;
  font-size: 0.875rem;
}
.evidence dt {
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.evidence dd {
  margin: 0;
}
.pdf-frame {
  border: 0;
  width: 100%;
  height: calc(100vh - 48px);
}
</style>
