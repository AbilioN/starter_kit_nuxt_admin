<script setup lang="ts">
import EventPlanTab from '~/components/events/EventPlanTab.vue';
import EventSeatingTab from '~/components/events/EventSeatingTab.vue';
import EventBoxOfficeTab from '~/components/events/EventBoxOfficeTab.vue';
import EventMenuTab from '~/components/events/EventMenuTab.vue';
import EventPaymentsTab from '~/components/events/EventPaymentsTab.vue';
import { PORTAL_MODULE_KEYS, type PortalModuleChoice, type PortalModuleKey, type PortalModuleSettings } from '~/types/menus';
import type { EventPortal } from '~/types/events';
import { formatDateTime } from '~/utils/crm';
import { formatEventDates, stateColor } from '~/utils/events';

/**
 * One event (root docs/28 §14): the booking and its state, then its plan,
 * its guests and seating, and — when seats are on sale — the box office.
 *
 * What the person may do comes from the server (`can.edit`, `can.sell`): a
 * deal's event follows the deal, the tenant's own event needs `event-*`.
 */
definePageMeta({ middleware: ['auth'] });

const { t, locale } = useI18n();
const route = useRoute();
const notification = useNotification();
const store = useEvent();
const { detail, loading, saving, error, forbidden } = store;
const catalogue = usePlanCatalogue();

const id = computed(() => String(route.params.id));
const event = computed(() => detail.value);
const canEdit = computed(() => !!event.value?.can.edit && event.value.state !== 'released');
const plan = computed(() => event.value?.plan ?? null);

type Tab = 'plan' | 'seating' | 'box-office' | 'menu' | 'payments';
const TABS: Tab[] = ['plan', 'seating', 'box-office', 'menu', 'payments'];
/** `?tab=` names the tab to open, as the bell's links do (root docs/33 §8). */
const requestedTab = (): Tab | null => {
  const asked = route.query.tab;
  return typeof asked === 'string' && (TABS as string[]).includes(asked) ? asked as Tab : null;
};
const tab = ref<Tab>(requestedTab() ?? 'plan');

/* ── the client portal's modules, and the menu (docs/30) ─────────────── */

const portal = computed<EventPortal>(() => event.value?.portal ?? { override: null, pipeline: null, effective: null });
/** On when the server says so, or this event switches it on. */
const menuOn = computed(() => portal.value.effective?.menu ?? portal.value.override?.menu ?? false);
const menu = useEventMenu();

watch([id, menuOn], ([eventId, on]) => {
  if (on) menu.load(eventId);
}, { immediate: true });

// A guest added, renamed, retagged or removed changes who eats what.
watch(() => event.value?.guests, () => {
  if (menuOn.value && menu.view.value) menu.reload();
});

/* ── payments (docs/31 §4): the tab is there for a deal's event ─────── */

const { hasPermission } = usePermissions();
const paymentsOn = computed(() => portal.value.effective?.payments ?? portal.value.override?.payments ?? false);
const showPayments = computed(() => !!event.value && !event.value.masked && (!!event.value.deal || paymentsOn.value));
/** Changing needs `payment-manage` and edit rights; a released event still lets staff settle what exists. */
const canChangeCharges = computed(() => !!event.value?.can.edit && hasPermission('payment-manage'));
const charges = useEventCharges();
const chargesFor = ref<string | null>(null);
const overdueCount = computed(() => charges.view.value?.charges.filter(c => c.overdue).length ?? 0);

watch([tab, id], ([current, eventId]) => {
  if (current === 'payments' && chargesFor.value !== eventId) {
    chargesFor.value = eventId;
    charges.load(eventId);
  }
});

/** The tabs this event has, in order; the shown one is always among them. */
const tabs = computed<Tab[]>(() => [
  ...(plan.value ? (['plan', 'seating'] as Tab[]) : []),
  ...(plan.value?.sells_seats ? (['box-office'] as Tab[]) : []),
  ...(menuOn.value ? (['menu'] as Tab[]) : []),
  ...(showPayments.value ? (['payments'] as Tab[]) : []),
]);
watch(tabs, (list) => {
  if (list.length && !list.includes(tab.value)) tab.value = list[0];
}, { immediate: true });
// A link to this same event with another tab, followed from the bell.
watch(() => route.query.tab, () => {
  const asked = requestedTab();
  if (asked && tabs.value.includes(asked)) tab.value = asked;
});

const modulesOpen = ref(false);
const moduleChoice = reactive<Record<PortalModuleKey, PortalModuleChoice>>({ guests: 'inherit', seating: 'inherit', menu: 'inherit', payments: 'inherit' });

const openModules = () => {
  const override = portal.value.override ?? {};
  for (const key of PORTAL_MODULE_KEYS) {
    moduleChoice[key] = override[key] === undefined ? 'inherit' : override[key] ? 'on' : 'off';
  }
  modulesOpen.value = true;
};

/** What "as the pipeline" means here, when the server's answer tells it. */
const inherited = (key: PortalModuleKey): boolean | null => {
  const value = portal.value.pipeline?.[key];
  return typeof value === 'boolean' ? value : null;
};

const saveModules = async (reset = false) => {
  let body: PortalModuleSettings | null = null;
  if (!reset) {
    const override: PortalModuleSettings = { ...(portal.value.override ?? {}) };
    for (const key of PORTAL_MODULE_KEYS) {
      if (moduleChoice[key] === 'inherit') delete override[key];
      else override[key] = moduleChoice[key] === 'on';
    }
    body = Object.keys(override).length > 0 ? override : null;
  }
  if (await store.setPortalModules(body)) {
    modulesOpen.value = false;
    notification.success(t('events.portal.saved'));
  }
};

/* ── state actions ───────────────────────────────────────────────────── */

const extending = ref(false);
const extendDays = ref<number | string>(7);
const releasing = ref(false);

const doConfirm = async () => {
  if (await store.confirm()) notification.success(t('events.actions.confirmed'));
};

const doExtend = async () => {
  const days = Math.round(Number(extendDays.value));
  if (!(days > 0)) return;
  if (await store.extendHold(days)) {
    extending.value = false;
    notification.success(t('events.actions.extended'));
  }
};

const doRelease = async () => {
  const done = await store.release();
  releasing.value = false;
  if (done) notification.success(t('events.actions.released'));
};

const toggleSells = async (on: boolean | null) => {
  if (await store.setSellsSeats(!!on)) notification.success(on ? t('events.actions.onSale') : t('events.actions.offSale'));
};

onMounted(() => {
  store.load(id.value);
  catalogue.load();
});
watch(id, next => store.load(next));
</script>

<template>
  <div class="pb-16">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" to="/events">{{ t('events.list.title') }}</v-btn>

    <v-progress-linear v-if="loading && !event" indeterminate />
    <v-alert v-if="forbidden" type="info" variant="tonal" icon="mdi-lock-outline">{{ error }}</v-alert>
    <v-alert
      v-else-if="error"
      type="error"
      variant="tonal"
      class="mb-4"
      closable
      data-testid="event-error"
      @click:close="error = null"
    >{{ error }}</v-alert>

    <template v-if="event && !forbidden">
      <div class="d-flex align-start justify-space-between flex-wrap ga-2 mb-4">
        <div>
          <h1 class="text-h4 font-weight-bold" data-testid="event-heading">
            <template v-if="event.masked">{{ t('crm.common.private') }}</template>
            <template v-else>{{ event.title || t('events.untitled') }}</template>
          </h1>
          <div class="text-body-1 text-medium-emphasis d-flex flex-wrap align-center ga-2 mt-1">
            <span><v-icon size="18">mdi-floor-plan</v-icon> {{ event.resource.name }}</span>
            <span>· {{ formatEventDates(event.starts_at, event.ends_at, locale) }}</span>
            <v-chip size="small" variant="tonal" :color="stateColor(event.state)" :data-state="event.state" data-testid="event-state">{{ t(`events.states.${event.state}`) }}</v-chip>
            <span v-if="event.state === 'held' && event.hold_expires_at" class="text-body-2" data-testid="event-hold-expiry">
              {{ t('events.holdExpires', { date: formatDateTime(event.hold_expires_at, locale) }) }}
            </span>
            <span v-if="event.deal">· <NuxtLink :to="`/deals/${event.deal.id}`" data-testid="event-deal">{{ event.deal.title }}</NuxtLink></span>
            <span v-else-if="event.own_event">· {{ t('events.ownEvent') }}</span>
          </div>
        </div>
        <div v-if="canEdit" class="d-flex flex-wrap align-center ga-2">
          <v-switch
            v-if="plan"
            :model-value="plan.sells_seats"
            :label="t('events.fields.sellsSeats')"
            :disabled="saving"
            color="primary"
            density="compact"
            hide-details
            class="mr-2"
            data-testid="event-sells-seats"
            @update:model-value="toggleSells"
          />
          <v-btn v-if="event.deal" variant="outlined" prepend-icon="mdi-account-key-outline" data-testid="event-portal" @click="openModules">{{ t('events.portal.title') }}</v-btn>
          <v-btn v-if="event.state === 'held'" color="primary" variant="flat" prepend-icon="mdi-check" :loading="saving" data-testid="event-confirm" @click="doConfirm">{{ t('events.actions.confirm') }}</v-btn>
          <v-btn v-if="event.state === 'held'" variant="outlined" prepend-icon="mdi-timer-plus-outline" data-testid="event-extend" @click="extending = true">{{ t('events.actions.extend') }}</v-btn>
          <v-btn variant="outlined" color="error" prepend-icon="mdi-calendar-remove-outline" data-testid="event-release" @click="releasing = true">{{ t('events.actions.release') }}</v-btn>
        </div>
      </div>

      <v-alert v-if="event.state === 'released'" type="info" variant="tonal" density="compact" class="mb-4" data-testid="event-released">
        {{ t('events.releasedBanner') }}<span v-if="event.release_reason"> ({{ t(`events.releaseReasons.${event.release_reason}`, event.release_reason) }})</span>
      </v-alert>

      <v-alert v-if="!plan" type="info" variant="tonal" density="compact" :class="{ 'mb-3': tabs.length > 0 }">{{ t('events.noPlan') }}</v-alert>

      <template v-if="tabs.length">
        <v-tabs v-model="tab" color="primary" class="mb-3">
          <template v-if="plan">
            <v-tab value="plan" data-testid="tab-plan"><v-icon start>mdi-floor-plan</v-icon>{{ t('events.tabs.plan') }}</v-tab>
            <v-tab value="seating" data-testid="tab-seating">
              <v-icon start>mdi-account-group-outline</v-icon>{{ t('events.tabs.seating') }}
              <v-chip size="x-small" class="ml-2" variant="tonal">{{ plan.seated_count }}/{{ plan.guest_count }}</v-chip>
            </v-tab>
            <v-tab v-if="plan.sells_seats" value="box-office" data-testid="tab-box-office">
              <v-icon start>mdi-ticket-outline</v-icon>{{ t('events.tabs.boxOffice') }}
              <v-chip size="x-small" class="ml-2" variant="tonal">{{ plan.sold_count }}</v-chip>
            </v-tab>
          </template>
          <v-tab v-if="menuOn" value="menu" data-testid="tab-menu">
            <v-icon start>mdi-silverware-fork-knife</v-icon>{{ t('events.tabs.menu') }}
            <v-chip v-if="menu.view.value" size="x-small" class="ml-2" variant="tonal" :data-state="menu.view.value.state">{{ t(`menus.states.${menu.view.value.state}`) }}</v-chip>
          </v-tab>
          <v-tab v-if="showPayments" value="payments" data-testid="tab-payments">
            <v-icon start>mdi-cash-multiple</v-icon>{{ t('events.tabs.payments') }}
            <v-chip v-if="overdueCount" size="x-small" class="ml-2" color="error" variant="flat">{{ t('payments.overdue') }}</v-chip>
          </v-tab>
        </v-tabs>

        <v-window v-model="tab">
          <template v-if="plan">
            <v-window-item value="plan">
              <EventPlanTab :store="store" :editable="canEdit" />
            </v-window-item>
            <v-window-item value="seating">
              <EventSeatingTab :store="store" :editable="canEdit" :menu="menuOn ? menu.view.value : null" />
            </v-window-item>
            <v-window-item v-if="plan.sells_seats" value="box-office">
              <EventBoxOfficeTab :store="store" :editable="canEdit" />
            </v-window-item>
          </template>
          <v-window-item v-if="menuOn" value="menu">
            <EventMenuTab :menu="menu" :editable="canEdit" />
          </v-window-item>
          <v-window-item v-if="showPayments" value="payments">
            <EventPaymentsTab :charges="charges" :editable="canChangeCharges" :open="event.state !== 'released'" :portal-on="paymentsOn" :starts-at="event.starts_at" />
          </v-window-item>
        </v-window>
      </template>
    </template>

    <!-- The client portal's switches for this event (docs/30 §3.2). Named in the help corpus: "Client portal". -->
    <v-dialog v-model="modulesOpen" max-width="520">
      <v-card data-testid="event-portal-form">
        <v-card-title>{{ t('events.portal.title') }}</v-card-title>
        <v-card-text>
          <p class="text-body-2 text-medium-emphasis mb-3">{{ t('events.portal.subtitle') }}</p>
          <div v-for="key in PORTAL_MODULE_KEYS" :key="key" class="d-flex align-center flex-wrap ga-2 mb-2">
            <span class="text-body-1" style="min-width: 120px">{{ t(`crm.pipelines.portal.${key}`) }}</span>
            <v-btn-toggle
              v-model="moduleChoice[key]"
              mandatory
              density="compact"
              variant="outlined"
              divided
              color="primary"
              :disabled="key === 'seating' && moduleChoice.guests === 'off'"
              :data-testid="`event-portal-${key}`"
            >
              <v-btn value="inherit" size="small" :data-testid="`event-portal-${key}-inherit`">
                {{ inherited(key) === null ? t('events.portal.inherit') : t('events.portal.inheritValue', { value: inherited(key) ? t('events.portal.on') : t('events.portal.off') }) }}
              </v-btn>
              <v-btn value="on" size="small" :data-testid="`event-portal-${key}-on`">{{ t('events.portal.on') }}</v-btn>
              <v-btn value="off" size="small" :data-testid="`event-portal-${key}-off`">{{ t('events.portal.off') }}</v-btn>
            </v-btn-toggle>
          </div>
          <p class="text-caption text-medium-emphasis mb-0">{{ t('events.portal.hint') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-btn v-if="portal.override" variant="text" :loading="saving" data-testid="event-portal-reset" @click="saveModules(true)">{{ t('events.portal.reset') }}</v-btn>
          <v-spacer />
          <v-btn variant="text" @click="modulesOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" data-testid="event-portal-save" @click="saveModules()">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="extending" max-width="400">
      <v-card>
        <v-card-title>{{ t('events.actions.extendTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="extendDays" type="number" min="1" max="365" :label="t('events.actions.extendDays')" variant="outlined" density="compact" hide-details autofocus data-testid="event-extend-days" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="extending = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" data-testid="event-extend-save" @click="doExtend">{{ t('events.actions.extend') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="releasing" max-width="460">
      <v-card>
        <v-card-title>{{ t('events.actions.releaseTitle') }}</v-card-title>
        <v-card-text>{{ t('events.actions.releaseBody') }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="releasing = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="saving" data-testid="event-release-confirm" @click="doRelease">{{ t('events.actions.release') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
