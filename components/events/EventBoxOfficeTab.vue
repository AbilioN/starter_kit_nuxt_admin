<script setup lang="ts">
import PlanCanvas from '~/components/plans/PlanCanvas.vue';
import { CrmService } from '~/services/CrmService';
import type { EventStore } from '~/composables/useEvent';
import { crmErrorMessage, formatDateTime, formatMoney } from '~/utils/crm';
import { boxOfficeStates, parseSeatInput, priceBasket, seatIndex } from '~/utils/events';
import type { PaymentState, SeatSale } from '~/types/events';

/**
 * The box office (root docs/28 §14): staff sell numbered seats at the
 * tenant's own events and mark the payment by hand — no gateway, no public
 * page. A price per section, a basket picked on the map or typed as labels
 * ("A1-A4, B7"), a buyer from the contacts, and the sales made so far.
 *
 * A seat sold by a colleague while this screen was open is refused by the
 * server (`seats_taken`): the event is refetched, those seats leave the
 * basket, and the rest stay picked.
 */
const props = defineProps<{ store: EventStore; editable: boolean }>();

const { t, locale } = useI18n();
const notification = useNotification();
const { hasPermission } = usePermissions();
const catalogue = usePlanCatalogue();
const crm = new CrmService();
const { detail, saving } = props.store;

const plan = computed(() => detail.value!.plan!);
const structure = computed(() => detail.value!.structure?.document ?? null);
const index = computed(() => seatIndex(plan.value.document));
const occupants = computed(() => detail.value!.seats ?? {});
const prices = computed(() => detail.value!.prices ?? []);
const sales = computed(() => detail.value!.sales ?? []);
/** New sales need a confirmed date: a hold lapses on its own, and tickets would outlive it. */
const canSell = computed(() => detail.value!.can.sell && detail.value!.state === 'confirmed');
/** Existing sales stay manageable in any state, so none is ever trapped. */
const canManageSales = computed(() => detail.value!.can.sell);
const waitsForConfirmation = computed(() => detail.value!.can.sell && detail.value!.state === 'held');

const labelOf = (seatId: string) => index.value.seats.get(seatId)?.label ?? seatId;
const money = (value: string | number) => formatMoney(value, plan.value.currency, locale.value);
const sectionName = (section: string) => section || t('events.boxOffice.defaultSection');

/* ── price list ───────────────────────────────────────────────────────── */

/** Every section the plan's seats name, and any priced section the plan no longer has. */
const sectionKeys = computed(() => {
  const keys = new Set<string>(Object.keys(plan.value.summary?.sections ?? {}));
  for (const p of prices.value) keys.add(p.section);
  if (!keys.size) keys.add('');
  return [...keys].sort((a, b) => (a === '' ? -1 : b === '' ? 1 : a.localeCompare(b)));
});
const seatsIn = (section: string) => plan.value.summary?.sections?.[section] ?? 0;

const priceDraft = ref<Record<string, string>>({});
const pricesKey = computed(() => JSON.stringify(prices.value));
watch(pricesKey, () => {
  priceDraft.value = Object.fromEntries(prices.value.map(p => [p.section, String(Number(p.price))]));
}, { immediate: true });

const priceError = ref<string | null>(null);

const savePrices = async () => {
  priceError.value = null;
  const list = sectionKeys.value
    .filter(s => (priceDraft.value[s] ?? '').toString().trim() !== '')
    .map(s => ({ section: s, price: String(Number(priceDraft.value[s])) }));
  if (list.some(p => !(Number(p.price) >= 0))) {
    priceError.value = t('events.boxOffice.badPrice');
    return;
  }
  if (await props.store.setPrices(list)) {
    notification.success(t('events.boxOffice.pricesSaved'));
  } else {
    priceError.value = props.store.error.value;
    props.store.error.value = null;
  }
};

/* ── the basket ───────────────────────────────────────────────────────── */

const selected = ref<string[]>([]);
const states = computed(() => boxOfficeStates(occupants.value, selected.value));
const basket = computed(() => priceBasket(selected.value, index.value, prices.value));

// A seat taken or drawn away since it was picked leaves the basket.
watch([occupants, index], () => {
  selected.value = selected.value.filter(id => index.value.seats.has(id) && !occupants.value[id]);
});

const onSeatClick = (seatId: string) => {
  if (!canSell.value || occupants.value[seatId]) return;
  selected.value = selected.value.includes(seatId)
    ? selected.value.filter(id => id !== seatId)
    : [...selected.value, seatId];
};

const seatsText = ref('');
const seatsTextError = ref<string | null>(null);

const applySeatsText = () => {
  seatsTextError.value = null;
  const parsed = parseSeatInput(seatsText.value, index.value);
  const taken = parsed.ids.filter(id => occupants.value[id]);
  const free = parsed.ids.filter(id => !occupants.value[id] && !selected.value.includes(id));
  selected.value = [...selected.value, ...free];

  const problems: string[] = [];
  if (parsed.unknown.length) problems.push(t('events.seats.unknown', { labels: parsed.unknown.join(', ') }));
  if (parsed.ambiguous.length) problems.push(t('events.seats.ambiguous', { labels: parsed.ambiguous.join(', ') }));
  if (taken.length) problems.push(t('events.seats.taken', { labels: taken.map(labelOf).join(', ') }));
  if (problems.length) seatsTextError.value = problems.join(' ');
  else seatsText.value = '';
};

const unpick = (seatId: string) => {
  selected.value = selected.value.filter(id => id !== seatId);
};

/* ── the buyer ────────────────────────────────────────────────────────── */

const buyerId = ref<string | null>(null);
const buyerSearch = ref('');
const buyerItems = ref<{ value: string; title: string }[]>([]);
const searching = ref(false);
const canCreateContact = computed(() => hasPermission('contact-create'));

let timer: ReturnType<typeof setTimeout> | null = null;
watch(buyerSearch, (term) => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    const q = (term ?? '').trim();
    if (q.length < 2) return;
    const picked = buyerItems.value.find(i => i.value === buyerId.value);
    if (picked && picked.title === q) return;
    searching.value = true;
    try {
      const rows = await crm.searchContacts(q);
      const items = rows.map(r => ({ value: r.id, title: [r.name, r.email].filter(Boolean).join(' · ') }));
      buyerItems.value = picked && !items.some(i => i.value === picked.value) ? [picked, ...items] : items;
    } catch {
      // A search that fails leaves the list as it was.
    } finally {
      searching.value = false;
    }
  }, 300);
});

const contactOpen = ref(false);
const contactDraft = reactive({ name: '', email: '', phone: '' });
const contactError = ref<string | null>(null);
const contactSaving = ref(false);

const openContact = () => {
  contactDraft.name = buyerSearch.value?.trim() ?? '';
  contactDraft.email = '';
  contactDraft.phone = '';
  contactError.value = null;
  contactOpen.value = true;
};

const saveContact = async () => {
  if (!contactDraft.name.trim()) return;
  contactSaving.value = true;
  contactError.value = null;
  try {
    const contact = await crm.createContact({
      name: contactDraft.name.trim(),
      email: contactDraft.email.trim() || null,
      phone: contactDraft.phone.trim() || null,
    });
    buyerItems.value = [{ value: contact.id, title: contact.name ?? contactDraft.name.trim() }];
    buyerId.value = contact.id;
    contactOpen.value = false;
  } catch (e) {
    contactError.value = crmErrorMessage(e);
  } finally {
    contactSaving.value = false;
  }
};

/* ── selling ──────────────────────────────────────────────────────────── */

const payment = ref<PaymentState>('pending');
const note = ref('');
const sellError = ref<string | null>(null);

const canSubmit = computed(() => canSell.value && !!buyerId.value && selected.value.length > 0 && !basket.value.unpriced.length);

const sell = async () => {
  if (!canSubmit.value) return;
  sellError.value = null;
  const picked = [...selected.value];
  const sale = await props.store.sell({
    contact_id: buyerId.value!,
    seat_ids: picked,
    payment_state: payment.value,
    note: note.value.trim() || null,
  });

  if (sale) {
    selected.value = [];
    note.value = '';
    seatsText.value = '';
    notification.success(t('events.boxOffice.sold', { n: sale.seat_count, total: money(sale.total) }, sale.seat_count));
    return;
  }

  const refusal = props.store.refusal.value;
  if (refusal?.code === 'seats_taken') {
    const taken = (refusal.data.seats as string[] | undefined) ?? [];
    selected.value = picked.filter(id => !taken.includes(id) && !occupants.value[id]);
    sellError.value = t('events.boxOffice.takenMeanwhile', { seats: taken.map(labelOf).join(', ') }, taken.length);
  } else {
    sellError.value = props.store.error.value;
  }
  props.store.error.value = null;
};

/* ── sales ────────────────────────────────────────────────────────────── */

const salesError = ref<string | null>(null);
const cancelling = ref<SeatSale | null>(null);

const saleState = (sale: SeatSale): { label: string; color: string } => {
  if (sale.cancelled_at) return { label: t('events.boxOffice.cancelled'), color: 'grey' };
  return sale.payment_state === 'paid'
    ? { label: t('events.boxOffice.paid'), color: 'success' }
    : { label: t('events.boxOffice.pending'), color: 'warning' };
};

const setPayment = async (sale: SeatSale, state: PaymentState) => {
  salesError.value = null;
  if (await props.store.setPayment(sale.id, state)) {
    notification.success(state === 'paid' ? t('events.boxOffice.markedPaid') : t('events.boxOffice.markedPending'));
  } else {
    salesError.value = props.store.error.value;
    props.store.error.value = null;
  }
};

const cancelSale = async () => {
  if (!cancelling.value) return;
  salesError.value = null;
  const ok = await props.store.cancelSale(cancelling.value.id);
  cancelling.value = null;
  if (ok) {
    notification.success(t('events.boxOffice.saleCancelled'));
  } else {
    salesError.value = props.store.error.value;
    props.store.error.value = null;
  }
};
</script>

<template>
  <v-row>
    <v-col cols="12" lg="8">
      <v-card elevation="0" border class="box__card">
        <PlanCanvas
          :document="plan.document"
          :base="structure"
          :seat-states="states"
          :seats-interactive="canSell"
          :chair-colors="catalogue.chairColors.value"
          controls
          @seat-click="onSeatClick"
        />
        <div class="box__legend text-caption">
          <span><i class="dot dot--free" />{{ t('events.seats.free') }}</span>
          <span><i class="dot dot--selected" />{{ t('events.seats.inBasket') }}</span>
          <span><i class="dot dot--sold" />{{ t('events.seats.sold') }}</span>
          <span><i class="dot dot--assigned" />{{ t('events.seats.guest') }}</span>
        </div>
      </v-card>

      <v-card elevation="0" border class="mt-4">
        <v-card-title class="text-subtitle-1">{{ t('events.boxOffice.sales') }}</v-card-title>
        <v-alert v-if="salesError" type="error" variant="tonal" density="compact" class="mx-4 mb-2" closable @click:close="salesError = null">{{ salesError }}</v-alert>
        <v-table density="compact" data-testid="sales-table">
          <thead>
            <tr>
              <th>{{ t('events.boxOffice.buyer') }}</th>
              <th>{{ t('events.boxOffice.seats') }}</th>
              <th class="text-right">{{ t('events.plan.total') }}</th>
              <th>{{ t('events.fields.state') }}</th>
              <th>{{ t('events.boxOffice.when') }}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            <tr v-for="sale in sales" :key="sale.id" data-testid="sale-row" :class="{ 'text-medium-emphasis': !!sale.cancelled_at }">
              <td>
                <v-chip v-if="sale.contact_masked" size="small" variant="tonal" prepend-icon="mdi-lock-outline">{{ t('crm.common.private') }}</v-chip>
                <NuxtLink v-else-if="sale.contact" :to="`/contacts/${sale.contact.id}`">{{ sale.contact.name }}</NuxtLink>
              </td>
              <td data-testid="sale-seats">{{ sale.lines.map(l => l.seat_label).join(', ') }}</td>
              <td class="text-right text-no-wrap">{{ formatMoney(sale.total, sale.currency, locale) }}</td>
              <td><v-chip size="small" variant="tonal" :color="saleState(sale).color" :data-state="sale.cancelled_at ? 'cancelled' : sale.payment_state" data-testid="sale-state">{{ saleState(sale).label }}</v-chip></td>
              <td class="text-no-wrap text-caption">{{ formatDateTime(sale.created_at, locale) }}</td>
              <td class="text-right text-no-wrap">
                <template v-if="canManageSales && !sale.cancelled_at">
                  <v-btn
                    v-if="sale.payment_state === 'pending'"
                    size="x-small"
                    variant="tonal"
                    color="success"
                    :loading="saving"
                    data-testid="sale-paid"
                    @click="setPayment(sale, 'paid')"
                  >{{ t('events.boxOffice.markPaid') }}</v-btn>
                  <v-btn v-else size="x-small" variant="text" :loading="saving" data-testid="sale-pending" @click="setPayment(sale, 'pending')">{{ t('events.boxOffice.markPending') }}</v-btn>
                  <v-btn size="x-small" variant="text" color="error" class="ml-1" data-testid="sale-cancel" @click="cancelling = sale">{{ t('events.boxOffice.cancel') }}</v-btn>
                </template>
              </td>
            </tr>
            <tr v-if="!sales.length">
              <td colspan="6" class="text-center text-medium-emphasis py-4">{{ t('events.boxOffice.noSales') }}</td>
            </tr>
          </tbody>
        </v-table>
      </v-card>
    </v-col>

    <v-col cols="12" lg="4">
      <v-alert v-if="waitsForConfirmation" type="info" variant="tonal" density="compact" class="mb-4" data-testid="box-sell-held">{{ t('events.boxOffice.confirmFirst') }}</v-alert>
      <v-card v-if="canSell" elevation="0" border class="mb-4" data-testid="box-sell">
        <v-card-title class="text-subtitle-1">{{ t('events.boxOffice.sell') }}</v-card-title>
        <v-card-text>
          <div class="d-flex ga-2">
            <v-text-field
              v-model="seatsText"
              :label="t('events.boxOffice.seatsField')"
              :placeholder="t('events.boxOffice.seatsPlaceholder')"
              variant="outlined"
              density="compact"
              hide-details
              data-testid="seats-input"
              @keydown.enter="applySeatsText"
            />
            <v-btn variant="tonal" :disabled="!seatsText.trim()" data-testid="seats-apply" @click="applySeatsText">{{ t('events.boxOffice.pick') }}</v-btn>
          </div>
          <v-alert v-if="seatsTextError" type="warning" variant="tonal" density="compact" class="mt-2" data-testid="seats-input-error">{{ seatsTextError }}</v-alert>

          <div class="d-flex flex-wrap ga-1 mt-3" data-testid="basket">
            <v-chip v-for="id in selected" :key="id" size="small" closable color="primary" variant="tonal" @click:close="unpick(id)">{{ labelOf(id) }}</v-chip>
            <span v-if="!selected.length" class="text-caption text-medium-emphasis">{{ t('events.boxOffice.emptyBasket') }}</span>
          </div>
          <div class="d-flex text-body-1 font-weight-medium mt-2">
            <span data-testid="basket-count">{{ t('events.boxOffice.seatCount', { n: selected.length }, selected.length) }}</span>
            <v-spacer />
            <span data-testid="basket-total">{{ money(basket.total) }}</span>
          </div>
          <v-alert v-if="basket.unpriced.length" type="warning" variant="tonal" density="compact" class="mt-2" data-testid="basket-unpriced">
            {{ t('events.boxOffice.unpriced', { sections: basket.unpriced.map(sectionName).join(', ') }) }}
          </v-alert>

          <div class="d-flex ga-2 mt-4 align-start">
            <v-autocomplete
              v-model="buyerId"
              v-model:search="buyerSearch"
              :items="buyerItems"
              :loading="searching"
              :label="t('events.boxOffice.buyer') + ' *'"
              :no-data-text="t('events.boxOffice.searchBuyer')"
              variant="outlined"
              density="compact"
              hide-details
              no-filter
              data-testid="buyer"
            />
            <v-btn v-if="canCreateContact" icon="mdi-account-plus-outline" variant="tonal" size="small" class="mt-1" :title="t('events.boxOffice.newContact')" data-testid="buyer-new" @click="openContact" />
          </div>

          <v-btn-toggle v-model="payment" mandatory density="compact" variant="outlined" divided class="mt-3">
            <v-btn value="pending" size="small" data-testid="payment-pending">{{ t('events.boxOffice.pending') }}</v-btn>
            <v-btn value="paid" size="small" data-testid="payment-paid">{{ t('events.boxOffice.paid') }}</v-btn>
          </v-btn-toggle>
          <v-text-field v-model="note" :label="t('events.boxOffice.note')" variant="outlined" density="compact" maxlength="500" hide-details class="mt-3" data-testid="sale-note" />

          <v-alert v-if="sellError" type="error" variant="tonal" density="compact" class="mt-3" data-testid="sell-error">{{ sellError }}</v-alert>
          <v-btn block color="primary" variant="flat" class="mt-3" :disabled="!canSubmit" :loading="saving" data-testid="sell" @click="sell">
            {{ t('events.boxOffice.sellButton', { total: money(basket.total) }) }}
          </v-btn>
        </v-card-text>
      </v-card>

      <v-card elevation="0" border data-testid="price-list">
        <v-card-title class="text-subtitle-1">{{ t('events.boxOffice.prices') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="priceError" type="error" variant="tonal" density="compact" class="mb-2">{{ priceError }}</v-alert>
          <div v-for="section in sectionKeys" :key="section" class="d-flex align-center ga-2 mb-2">
            <div class="flex-grow-1">
              <div class="text-body-2 font-weight-medium">{{ sectionName(section) }}</div>
              <div class="text-caption text-medium-emphasis">{{ t('events.boxOffice.sectionSeats', { n: seatsIn(section) }, seatsIn(section)) }}</div>
            </div>
            <v-text-field
              v-model="priceDraft[section]"
              type="number"
              min="0"
              step="0.01"
              :suffix="plan.currency"
              :readonly="!editable"
              :placeholder="t('events.boxOffice.noPrice')"
              variant="outlined"
              density="compact"
              hide-details
              style="max-width: 150px"
              :data-testid="`price-${section || 'default'}`"
            />
          </div>
          <p class="text-caption text-medium-emphasis mb-0">{{ t('events.boxOffice.pricesHint') }}</p>
        </v-card-text>
        <v-card-actions v-if="editable">
          <v-spacer />
          <v-btn color="primary" variant="tonal" :loading="saving" data-testid="prices-save" @click="savePrices">{{ t('events.boxOffice.savePrices') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-col>

    <v-dialog v-model="contactOpen" max-width="440">
      <v-card data-testid="contact-new-form">
        <v-card-title>{{ t('events.boxOffice.newContact') }}</v-card-title>
        <v-card-text>
          <v-alert v-if="contactError" type="error" variant="tonal" density="compact" class="mb-3">{{ contactError }}</v-alert>
          <v-text-field v-model="contactDraft.name" :label="t('crm.contacts.fields.name') + ' *'" variant="outlined" density="compact" autofocus data-testid="contact-new-name" />
          <v-text-field v-model="contactDraft.email" type="email" :label="t('crm.contacts.fields.email')" variant="outlined" density="compact" data-testid="contact-new-email" />
          <v-text-field v-model="contactDraft.phone" :label="t('crm.contacts.fields.phone')" variant="outlined" density="compact" hide-details data-testid="contact-new-phone" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="contactOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!contactDraft.name.trim()" :loading="contactSaving" data-testid="contact-new-save" @click="saveContact">{{ t('common.actions.create') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="!!cancelling" max-width="440" @update:model-value="cancelling = null">
      <v-card>
        <v-card-title>{{ t('events.boxOffice.cancelTitle') }}</v-card-title>
        <v-card-text>{{ t('events.boxOffice.cancelBody', { seats: cancelling?.lines.map(l => l.seat_label).join(', ') ?? '' }) }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="cancelling = null">{{ t('common.actions.back') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="saving" data-testid="sale-cancel-confirm" @click="cancelSale">{{ t('events.boxOffice.cancel') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-row>
</template>

<style scoped>
.box__card {
  position: relative;
  height: calc(100vh - 300px);
  min-height: 480px;
  overflow: hidden;
}
.box__legend {
  position: absolute;
  left: 12px;
  bottom: 10px;
  display: flex;
  gap: 12px;
  padding: 4px 8px;
  border-radius: 6px;
  background: rgba(var(--v-theme-surface), 0.9);
  pointer-events: none;
}
.dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 4px;
  border-radius: 50%;
  border: 1px solid #64748B;
  vertical-align: middle;
}
.dot--free { background: #FFFFFF; }
.dot--assigned { background: #16A34A; }
.dot--sold { background: #DC2626; }
.dot--selected { background: #2563EB; }
</style>
