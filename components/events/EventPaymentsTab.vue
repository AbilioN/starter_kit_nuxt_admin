<script setup lang="ts">
import type { Charge, ChargeDraft, PaymentPlanDraft, PreviewLine } from '~/types/payments';
import { CHARGE_LIMITS } from '~/types/payments';
import type { EventChargesStore } from '~/composables/useEventCharges';
import { crmErrorMessage, formatDateTime, formatMoney } from '~/utils/crm';
import { centsOrNull, isoDay, planLines } from '~/utils/payments';

/**
 * An event's charges (root docs/31 §4, §5.4): what the client owes and
 * when, what was paid and how, and the staff's changes: add a charge, build
 * a payment plan from the suggested total, edit, mark paid or unpaid,
 * cancel, reorder. A payment in the portal is simulated: no money moves, and
 * every place that shows one says so.
 *
 * Changing needs `payment-manage` and edit rights on the event (`editable`).
 * Names used by the help corpus: "Payments", "Add a charge", "Build a
 * payment plan", "Mark as paid", "Mark as unpaid", "Cancel", "Simulated",
 * "Marked by hand", "Overdue".
 */
const props = defineProps<{
  charges: EventChargesStore;
  editable: boolean;
  /** False on a released event: no new charges or plans (409 `released`), but what exists can still be settled. */
  open: boolean;
  /** Whether the client sees them: the Payments module of "Client portal". */
  portalOn: boolean;
  /** The event's start (ISO), for the plan's default dates. */
  startsAt: string;
}>();

const { t, locale } = useI18n();
const notification = useNotification();

const view = computed(() => props.charges.view.value);
const list = computed(() => view.value?.charges ?? []);
const currency = computed(() => view.value?.currency ?? 'EUR');
const money = (value: string | null | undefined) => formatMoney(value ?? '0', currency.value, locale.value);

/** A YYYY-MM-DD day in the reader's words, without a time zone moving it. */
const day = (value: string | null | undefined): string => {
  if (!value) return '';
  const d = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? value : new Intl.DateTimeFormat(locale.value, { dateStyle: 'medium', timeZone: 'UTC' }).format(d);
};

/** "Simulated" for the portal's provider, "Marked by hand" for staff. */
const providerLabel = (provider: string) =>
  provider === 'simulated' ? t('payments.history.simulated') : provider === 'manual' ? t('payments.via.manual') : provider;

const stateColor = (charge: Charge) =>
  charge.state === 'paid' ? 'success' : charge.state === 'cancelled' ? undefined : charge.overdue ? 'error' : 'warning';

/**
 * What this admin may do: the server says (`can`); until it has, the page's
 * own reading of `payment-manage`, edit rights and an open event.
 */
const can = computed(() => view.value?.can ?? { create: props.editable && props.open, edit: props.editable && props.open, settle: props.editable });

/** A plan only starts an event's charges: any charge not cancelled makes it a 409 `plan_exists`. */
const planAllowed = computed(() => !list.value.some(c => c.state !== 'cancelled'));

/* ── history ─────────────────────────────────────────────────────────── */

const historyOpen = ref<Record<string, boolean>>({});

/* ── reorder by drag ─────────────────────────────────────────────────── */

const dragFrom = ref<number | null>(null);

const drop = (to: number) => {
  const from = dragFrom.value;
  dragFrom.value = null;
  if (from === null || from === to) return;
  const ids = list.value.map(c => c.id);
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved);
  props.charges.reorder(ids);
};

/* ── add or edit a charge ────────────────────────────────────────────── */

const chargeOpen = ref(false);
const editing = ref<Charge | null>(null);
const chargeDraft = reactive<ChargeDraft>({ description: '', amount: '', due_on: null });
const chargeTried = ref(false);

const amountValid = (value: string) => {
  const cents = centsOrNull(value);
  return cents !== null && cents > 0 && /^\d+([.,]\d{1,2})?$/.test(value.trim());
};

const chargeProblems = computed(() => ({
  description: !chargeDraft.description.trim()
    ? t('payments.form.descriptionRequired')
    : chargeDraft.description.trim().length > CHARGE_LIMITS.description ? t('payments.form.tooLong', { max: CHARGE_LIMITS.description }) : null,
  amount: amountValid(String(chargeDraft.amount ?? '')) ? null : t('payments.form.amountInvalid'),
}));

const serverError = (key: string) => props.charges.fieldErrors.value[key]?.[0] ?? null;

const openCharge = (charge: Charge | null) => {
  editing.value = charge;
  chargeDraft.description = charge?.description ?? '';
  chargeDraft.amount = charge?.amount ?? '';
  chargeDraft.due_on = charge?.due_on ?? null;
  chargeTried.value = false;
  props.charges.error.value = null;
  props.charges.fieldErrors.value = {};
  chargeOpen.value = true;
};

const saveCharge = async () => {
  chargeTried.value = true;
  if (chargeProblems.value.description || chargeProblems.value.amount) return;
  const draft = { ...chargeDraft, amount: String(chargeDraft.amount) };
  const ok = editing.value ? await props.charges.update(editing.value.id, draft) : await props.charges.add(draft);
  if (ok) {
    chargeOpen.value = false;
    notification.success(editing.value ? t('payments.saved.updated') : t('payments.saved.added'));
  }
};

/* ── mark as paid ────────────────────────────────────────────────────── */

const paidOpen = ref(false);
const paidCharge = ref<Charge | null>(null);
const paidReference = ref('');
const paidOn = ref('');

const openPaid = (charge: Charge) => {
  paidCharge.value = charge;
  paidReference.value = '';
  paidOn.value = isoDay();
  props.charges.error.value = null;
  paidOpen.value = true;
};

const savePaid = async () => {
  if (!paidCharge.value) return;
  const ok = await props.charges.markPaid(paidCharge.value.id, { reference: paidReference.value, paid_at: paidOn.value || null });
  if (ok) {
    paidOpen.value = false;
    notification.success(t('payments.saved.paid'));
  }
};

/* ── mark as unpaid, cancel: asked first ─────────────────────────────── */

const confirming = ref<{ kind: 'unpaid' | 'cancel'; charge: Charge } | null>(null);

const confirmAction = async () => {
  const pending = confirming.value;
  if (!pending) return;
  const ok = pending.kind === 'unpaid'
    ? await props.charges.markUnpaid(pending.charge.id)
    : await props.charges.cancel(pending.charge.id);
  confirming.value = null;
  if (ok) notification.success(pending.kind === 'unpaid' ? t('payments.saved.unpaid') : t('payments.saved.cancelled'));
};

/* ── build a payment plan ────────────────────────────────────────────── */

const planOpen = ref(false);
const plan = reactive<PaymentPlanDraft>({ total: '', deposit_percent: 30, deposit_due_on: '', instalments: 0, balance_due_on: '' });

/** The suggestion, then sensible dates: the deposit in a week, the balance two weeks before the event. */
const openPlan = () => {
  const suggested = view.value?.suggested_total;
  const sum = centsOrNull(suggested?.sum ?? null);
  plan.total = sum && sum > 0 ? suggested!.sum : '';
  plan.deposit_percent = 30;
  plan.instalments = 0;
  const eventDay = (props.startsAt || '').slice(0, 10);
  const inAWeek = isoDay(7);
  plan.deposit_due_on = eventDay && eventDay < inAWeek ? isoDay() : inAWeek;
  const start = eventDay ? new Date(`${eventDay}T12:00:00`) : null;
  const beforeEvent = start ? isoDay(-14, start) : isoDay(30);
  plan.balance_due_on = beforeEvent > plan.deposit_due_on ? beforeEvent : (eventDay || plan.deposit_due_on);
  props.charges.error.value = null;
  props.charges.fieldErrors.value = {};
  planOpen.value = true;
};

/** The panel's own reckoning, shown at once; the server's lines replace it as soon as they come. */
const preview = computed(() => planLines(plan));
const serverLines = ref<PreviewLine[] | null>(null);
const previewError = ref<string | null>(null);
let previewRun = 0;
let previewTimer: ReturnType<typeof setTimeout> | null = null;

watch(() => ({ ...plan, open: planOpen.value }), (next) => {
  serverLines.value = null;
  previewError.value = null;
  if (previewTimer) clearTimeout(previewTimer);
  if (!next.open || !preview.value || plan.balance_due_on < plan.deposit_due_on) return;
  const run = ++previewRun;
  previewTimer = setTimeout(async () => {
    try {
      const lines = await props.charges.previewPlan({ ...plan, total: String(plan.total) });
      if (run === previewRun) serverLines.value = lines;
    } catch (e) {
      if (run === previewRun) previewError.value = crmErrorMessage(e);
    }
  }, 300);
}, { deep: true });

const planValid = computed(() => !!preview.value && plan.balance_due_on >= plan.deposit_due_on && !previewError.value);

const lineLabel = (line: { kind: string; index?: number; of?: number }) =>
  line.kind === 'instalment'
    ? t('payments.planForm.lines.instalment', { index: line.index, of: line.of })
    : t(`payments.planForm.lines.${line.kind}`);

const createPlan = async () => {
  if (!planValid.value) return;
  if (await props.charges.buildPlan({ ...plan, total: String(plan.total) })) {
    planOpen.value = false;
    notification.success(t('payments.saved.plan'));
  }
};
</script>

<template>
  <div data-testid="payments-tab">
    <v-alert type="info" variant="tonal" density="compact" icon="mdi-flask-outline" class="mb-3" data-testid="payments-simulated">
      {{ t('payments.simulatedBanner') }}
    </v-alert>
    <v-alert v-if="!portalOn" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="payments-module-off">
      {{ t('payments.moduleOff') }}
    </v-alert>

    <v-progress-linear v-if="charges.loading.value && !view" indeterminate class="mb-2" />
    <v-alert
      v-if="charges.error.value && !chargeOpen && !paidOpen && !planOpen"
      type="error"
      variant="tonal"
      density="compact"
      class="mb-3"
      closable
      data-testid="payments-error"
      @click:close="charges.error.value = null"
    >{{ charges.error.value }}</v-alert>

    <template v-if="view">
      <!-- Totals -->
      <v-row dense class="mb-2" data-testid="payments-totals">
        <v-col v-for="key in (['total', 'paid', 'outstanding', 'overdue'] as const)" :key="key" cols="6" md="3">
          <v-card elevation="0" border>
            <v-card-text class="py-3">
              <div class="text-caption text-medium-emphasis">{{ t(`payments.totals.${key}`) }}</div>
              <div
                class="text-h6"
                :class="{ 'text-error': key === 'overdue' && (centsOrNull(view.totals.overdue) ?? 0) > 0 }"
                :data-testid="`payments-${key}`"
                :data-amount="view.totals[key]"
              >{{ money(view.totals[key]) }}</div>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>

      <div v-if="can.create" class="d-flex flex-wrap align-center ga-2 mb-3">
        <v-btn color="primary" variant="flat" prepend-icon="mdi-plus" data-testid="payments-add" @click="openCharge(null)">{{ t('payments.add') }}</v-btn>
        <v-btn variant="outlined" prepend-icon="mdi-calendar-multiple-check" :disabled="!planAllowed" data-testid="payments-plan" @click="openPlan">{{ t('payments.plan') }}</v-btn>
        <span v-if="!planAllowed" class="text-caption text-medium-emphasis">{{ t('payments.planExists') }}</span>
      </div>

      <v-card elevation="0" border>
        <p v-if="!list.length" class="text-body-2 text-medium-emphasis pa-4 mb-0" data-testid="payments-empty">{{ t('payments.empty') }}</p>
        <div
          v-for="(charge, i) in list"
          :key="charge.id"
          class="charge-row px-4 py-3"
          :class="{ 'charge-row--cancelled': charge.state === 'cancelled', 'charge-row--dragging': dragFrom === i }"
          :draggable="can.settle"
          data-testid="charge-row"
          :data-description="charge.description"
          :data-state="charge.state"
          :data-overdue="charge.overdue ? 'true' : 'false'"
          @dragstart="dragFrom = i"
          @dragend="dragFrom = null"
          @dragover.prevent
          @drop.prevent="drop(i)"
        >
          <div class="d-flex align-start ga-3">
            <v-icon v-if="can.settle" class="charge-row__handle mt-1" :title="t('payments.dragHint')" data-testid="charge-drag">mdi-drag-vertical</v-icon>
            <div class="flex-grow-1">
              <div class="d-flex flex-wrap align-center ga-2">
                <span class="text-body-1 font-weight-medium">{{ charge.description }}</span>
                <v-chip size="x-small" variant="tonal" :color="stateColor(charge)" data-testid="charge-state">{{ t(`payments.states.${charge.state}`) }}</v-chip>
                <v-chip v-if="charge.overdue" size="x-small" color="error" variant="flat" data-testid="charge-overdue">{{ t('payments.overdue') }}</v-chip>
              </div>
              <div class="text-body-2 text-medium-emphasis d-flex flex-wrap ga-2 mt-1">
                <span data-testid="charge-due">{{ charge.due_on ? t('payments.due', { date: day(charge.due_on) }) : t('payments.noDue') }}</span>
                <template v-if="charge.state === 'paid'">
                  <span>· {{ t('payments.paidOn', { date: day(charge.paid_at) }) }}</span>
                  <v-chip v-if="charge.paid_via" size="x-small" variant="outlined" data-testid="charge-paid-via" :data-via="charge.paid_via">{{ t(`payments.via.${charge.paid_via}`) }}</v-chip>
                  <span v-if="charge.reference" data-testid="charge-reference">· {{ t('payments.reference', { ref: charge.reference }) }}</span>
                </template>
                <span v-else-if="charge.state === 'cancelled' && charge.cancelled_at">· {{ t('payments.cancelledOn', { date: day(charge.cancelled_at) }) }}</span>
                <span v-if="charge.reminders?.length" data-testid="charge-reminded" :data-kind="charge.reminders[0].kind">· {{ t('reminders.sentLine', { what: t(`reminders.kinds.${charge.reminders[0].kind}`), date: day(charge.reminders[0].sent_at) }) }}</span>
              </div>
            </div>
            <div class="text-body-1 font-weight-bold text-no-wrap" data-testid="charge-amount" :data-amount="charge.amount">{{ money(charge.amount) }}</div>
          </div>

          <div class="d-flex flex-wrap align-center ga-1 mt-2" :class="{ 'ml-9': can.settle }">
            <template v-if="can.settle">
              <template v-if="charge.state === 'pending'">
                <v-btn v-if="can.edit" size="small" variant="text" prepend-icon="mdi-pencil-outline" data-testid="charge-edit" @click="openCharge(charge)">{{ t('payments.actions.edit') }}</v-btn>
                <v-btn size="small" variant="text" color="success" prepend-icon="mdi-check" data-testid="charge-mark-paid" @click="openPaid(charge)">{{ t('payments.actions.markPaid') }}</v-btn>
                <v-btn size="small" variant="text" color="error" prepend-icon="mdi-close" data-testid="charge-cancel" @click="confirming = { kind: 'cancel', charge }">{{ t('payments.actions.cancel') }}</v-btn>
              </template>
              <v-btn v-else-if="charge.state === 'paid'" size="small" variant="text" prepend-icon="mdi-undo" data-testid="charge-mark-unpaid" @click="confirming = { kind: 'unpaid', charge }">{{ t('payments.actions.markUnpaid') }}</v-btn>
            </template>
            <v-btn
              size="small"
              variant="text"
              :append-icon="historyOpen[charge.id] ? 'mdi-chevron-up' : 'mdi-chevron-down'"
              data-testid="charge-history-toggle"
              @click="historyOpen[charge.id] = !historyOpen[charge.id]"
            >{{ t('payments.actions.history', { n: charge.attempts.length }) }}</v-btn>
          </div>

          <div v-if="historyOpen[charge.id]" class="charge-history mt-1" :class="{ 'ml-9': can.settle }" data-testid="charge-history">
            <p v-if="!charge.attempts.length" class="text-caption text-medium-emphasis mb-0">{{ t('payments.history.empty') }}</p>
            <div v-for="(attempt, k) in charge.attempts" :key="k" class="text-caption d-flex flex-wrap ga-2" data-testid="charge-attempt" :data-outcome="attempt.outcome" :data-provider="attempt.provider">
              <span>{{ formatDateTime(attempt.created_at, locale) }}</span>
              <v-chip size="x-small" variant="outlined">{{ providerLabel(attempt.provider) }}</v-chip>
              <span v-if="attempt.amount">{{ money(attempt.amount) }}</span>
              <span :class="attempt.outcome === 'succeeded' ? 'text-success' : 'text-error'">{{ t(`payments.history.${attempt.outcome}`) }}</span>
              <span>{{ attempt.by === 'client' ? t('payments.history.byClient') : attempt.actor_name ? t('payments.history.byAdmin', { name: attempt.actor_name }) : t('payments.history.byStaff') }}</span>
              <span v-if="attempt.reference">· {{ t('payments.reference', { ref: attempt.reference }) }}</span>
            </div>
          </div>
        </div>
      </v-card>
      <p v-if="can.settle && list.length > 1" class="text-caption text-medium-emphasis mt-1">{{ t('payments.dragHint') }}</p>
    </template>

    <!-- Add or edit a charge -->
    <v-dialog v-model="chargeOpen" max-width="480">
      <v-card data-testid="charge-form">
        <v-card-title>{{ editing ? t('payments.form.editTitle') : t('payments.form.addTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field
            v-model="chargeDraft.description"
            :label="t('payments.form.description') + ' *'"
            :placeholder="t('payments.form.descriptionPlaceholder')"
            :counter="CHARGE_LIMITS.description"
            :error-messages="(chargeTried && chargeProblems.description) || serverError('description') || undefined"
            variant="outlined"
            density="compact"
            autofocus
            data-testid="charge-description"
          />
          <v-text-field
            v-model="chargeDraft.amount"
            :label="t('payments.form.amount') + ' *'"
            :suffix="currency"
            :error-messages="(chargeTried && chargeProblems.amount) || serverError('amount') || undefined"
            inputmode="decimal"
            variant="outlined"
            density="compact"
            data-testid="charge-amount-input"
          />
          <v-text-field
            :model-value="chargeDraft.due_on ?? ''"
            :label="t('payments.form.dueOn')"
            :error-messages="serverError('due_on') || undefined"
            type="date"
            variant="outlined"
            density="compact"
            clearable
            data-testid="charge-due-input"
            @update:model-value="(v: string | null) => (chargeDraft.due_on = v || null)"
          />
          <v-alert v-if="charges.error.value" type="error" variant="tonal" density="compact" data-testid="charge-form-error">{{ charges.error.value }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="chargeOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="charges.saving.value" data-testid="charge-save" @click="saveCharge">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Mark as paid, by hand -->
    <v-dialog v-model="paidOpen" max-width="460">
      <v-card data-testid="charge-paid-form">
        <v-card-title>{{ t('payments.paid.title') }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-1"><strong>{{ paidCharge?.description }}</strong> · {{ money(paidCharge?.amount) }}</p>
          <p class="text-body-2 text-medium-emphasis mb-3">{{ t('payments.paid.body') }}</p>
          <v-text-field
            v-model="paidReference"
            :label="t('payments.paid.reference')"
            :counter="CHARGE_LIMITS.reference"
            variant="outlined"
            density="compact"
            data-testid="charge-paid-reference"
          />
          <v-text-field v-model="paidOn" :label="t('payments.paid.paidOn')" type="date" variant="outlined" density="compact" data-testid="charge-paid-on" />
          <v-alert v-if="charges.error.value" type="error" variant="tonal" density="compact">{{ charges.error.value }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="paidOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="success" variant="flat" :loading="charges.saving.value" :disabled="paidReference.length > CHARGE_LIMITS.reference" data-testid="charge-paid-save" @click="savePaid">{{ t('payments.actions.markPaid') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Mark as unpaid / cancel -->
    <v-dialog :model-value="!!confirming" max-width="440" @update:model-value="(v: boolean) => { if (!v) confirming = null; }">
      <v-card v-if="confirming" data-testid="charge-confirm-form">
        <v-card-title>{{ confirming.kind === 'unpaid' ? t('payments.unpaid.title') : t('payments.cancelDialog.title') }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 mb-1"><strong>{{ confirming.charge.description }}</strong> · {{ money(confirming.charge.amount) }}</p>
          <p class="text-body-2 mb-0">{{ confirming.kind === 'unpaid' ? t('payments.unpaid.body') : t('payments.cancelDialog.body') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirming = null">{{ t('payments.keep') }}</v-btn>
          <v-btn :color="confirming.kind === 'cancel' ? 'error' : 'primary'" variant="flat" :loading="charges.saving.value" data-testid="charge-confirm" @click="confirmAction">
            {{ confirming.kind === 'unpaid' ? t('payments.actions.markUnpaid') : t('payments.actions.cancel') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Build a payment plan -->
    <v-dialog v-model="planOpen" max-width="620">
      <v-card data-testid="plan-form">
        <v-card-title>{{ t('payments.planForm.title') }}</v-card-title>
        <v-card-text>
          <p v-if="view" class="text-body-2 text-medium-emphasis mb-3" data-testid="plan-suggested">
            {{ t('payments.planForm.suggested', { sum: money(view.suggested_total.sum), menu: money(view.suggested_total.menu_estimate), extras: money(view.suggested_total.extras_total) }) }}
          </p>
          <v-row dense>
            <v-col cols="12" sm="6">
              <v-text-field v-model="plan.total" :label="t('payments.planForm.total')" :suffix="currency" inputmode="decimal" variant="outlined" density="compact" :error-messages="serverError('total') || undefined" data-testid="plan-total" />
            </v-col>
            <v-col cols="6" sm="3">
              <v-text-field v-model.number="plan.deposit_percent" :label="t('payments.planForm.depositPercent')" type="number" min="0" max="100" suffix="%" variant="outlined" density="compact" :error-messages="serverError('deposit_percent') || undefined" data-testid="plan-deposit-percent" />
            </v-col>
            <v-col cols="6" sm="3">
              <v-text-field v-model.number="plan.instalments" :label="t('payments.planForm.instalments')" type="number" min="0" :max="CHARGE_LIMITS.instalments" variant="outlined" density="compact" :error-messages="serverError('instalments') || undefined" data-testid="plan-instalments" />
            </v-col>
            <v-col cols="6">
              <v-text-field v-model="plan.deposit_due_on" :label="t('payments.planForm.depositDue')" type="date" variant="outlined" density="compact" :error-messages="serverError('deposit_due_on') || undefined" data-testid="plan-deposit-due" />
            </v-col>
            <v-col cols="6">
              <v-text-field v-model="plan.balance_due_on" :label="t('payments.planForm.balanceDue')" type="date" variant="outlined" density="compact" :error-messages="serverError('balance_due_on') || undefined" data-testid="plan-balance-due" />
            </v-col>
          </v-row>

          <div class="text-subtitle-2 mb-1">{{ t('payments.planForm.preview') }}</div>
          <v-table v-if="serverLines" density="compact" data-testid="plan-preview" data-source="server">
            <tbody>
              <tr v-for="(line, i) in serverLines" :key="i" data-testid="plan-line" :data-description="line.description" :data-amount="line.amount" :data-due="line.due_on">
                <td>{{ line.description }}</td>
                <td>{{ day(line.due_on) }}</td>
                <td class="text-right font-weight-medium">{{ money(line.amount) }}</td>
              </tr>
            </tbody>
          </v-table>
          <v-table v-else-if="preview" density="compact" class="plan-preview--local" data-testid="plan-preview" data-source="local">
            <tbody>
              <tr v-for="(line, i) in preview" :key="i" data-testid="plan-line" :data-amount="line.amount" :data-due="line.due_on">
                <td>{{ lineLabel(line) }}</td>
                <td>{{ day(line.due_on) }}</td>
                <td class="text-right font-weight-medium">{{ money(line.amount) }}</td>
              </tr>
            </tbody>
          </v-table>
          <p v-else class="text-body-2 text-medium-emphasis">{{ t('payments.planForm.incomplete') }}</p>
          <p v-if="preview && plan.balance_due_on < plan.deposit_due_on" class="text-caption text-error mb-0">{{ t('payments.planForm.datesOrder') }}</p>
          <v-alert v-if="previewError" type="warning" variant="tonal" density="compact" class="mt-2" data-testid="plan-preview-error">{{ previewError }}</v-alert>
          <p class="text-caption text-medium-emphasis mt-2 mb-0">{{ t('payments.planForm.previewHint') }}</p>
          <v-alert v-if="charges.error.value" type="error" variant="tonal" density="compact" class="mt-2" data-testid="plan-error">{{ charges.error.value }}</v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="planOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="charges.saving.value" :disabled="!planValid" data-testid="plan-create" @click="createPlan">{{ t('payments.planForm.create') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.charge-row + .charge-row {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.charge-row--cancelled {
  opacity: 0.55;
}
.charge-row--dragging {
  opacity: 0.4;
}
.plan-preview--local {
  opacity: 0.6;
}
.charge-row__handle {
  cursor: grab;
}
</style>
