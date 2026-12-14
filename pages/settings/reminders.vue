<script setup lang="ts">
import { REMINDER_DEFAULTS, type ReminderSettings } from '~/types/reminders';

/**
 * Settings > Reminders (root docs/33 §8): which reminders go to customers
 * (by e-mail, from the tenant's templates) and to the team (in the bell,
 * and by e-mail unless switched off), and how long before. A "before"
 * reminder is a switch with its lead time; turning it off stores 0.
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

type Audience = 'customer' | 'staff';
interface Row { audience: Audience; key: string; label: string; unit?: 'days' | 'hours' }

const { t } = useI18n();
const { hasPermission } = usePermissions();
const notification = useNotification();
const { settings, rules, loading, saving, error, fieldErrors, load, save } = useReminderSettings();

const canEdit = computed(() => hasPermission('setting-update'));

const customerRows: Row[] = [
  { audience: 'customer', key: 'proposal_expiring_days', label: 'reminders.settings.proposalExpiring', unit: 'days' },
  { audience: 'customer', key: 'menu_closing_days', label: 'reminders.settings.menuClosing', unit: 'days' },
  { audience: 'customer', key: 'charge_due_days', label: 'reminders.settings.chargeDue', unit: 'days' },
  { audience: 'customer', key: 'charge_overdue', label: 'reminders.settings.chargeOverdue' },
];
const staffRows: Row[] = [
  { audience: 'staff', key: 'hold_expiring_hours', label: 'reminders.settings.holdExpiring', unit: 'hours' },
  { audience: 'staff', key: 'hold_lapsed', label: 'reminders.settings.holdLapsed' },
  { audience: 'staff', key: 'proposal_expired', label: 'reminders.settings.proposalExpired' },
  { audience: 'staff', key: 'charge_overdue', label: 'reminders.settings.chargeOverdue' },
];

const draft = ref<ReminderSettings>(JSON.parse(JSON.stringify(REMINDER_DEFAULTS)));
/** The lead time a switch turned off had, so turning it back on restores it. */
const lastLead: Record<string, number> = {};

const reset = () => {
  if (settings.value) draft.value = JSON.parse(JSON.stringify(settings.value));
};
const dirty = computed(() => !!settings.value && JSON.stringify(draft.value) !== JSON.stringify(settings.value));

const value = (row: Row): number | boolean => (draft.value[row.audience] as Record<string, number | boolean>)[row.key];
const set = (row: Row, next: number | boolean) => {
  (draft.value[row.audience] as Record<string, number | boolean>)[row.key] = next;
};

const isOn = (row: Row): boolean => (row.unit ? Number(value(row)) > 0 : !!value(row));
const toggle = (row: Row, on: boolean | null) => {
  if (!row.unit) return set(row, !!on);
  const id = `${row.audience}.${row.key}`;
  if (on) {
    set(row, lastLead[id] || (REMINDER_DEFAULTS[row.audience] as Record<string, number | boolean>)[row.key] as number);
  } else {
    if (Number(value(row)) > 0) lastLead[id] = Number(value(row));
    set(row, 0);
  }
};

const max = (row: Row): number | undefined => rules.value?.limits[`${row.audience}.${row.key}`];
const fieldError = (row: Row) => fieldErrors.value[`${row.audience}.${row.key}`]?.[0] ?? undefined;
const testId = (row: Row) => `reminder-${row.audience}-${row.key}`;

const onSave = async () => {
  if (await save(draft.value)) {
    reset();
    notification.success(t('reminders.settings.saved'));
  }
};

onMounted(async () => {
  await load();
  reset();
});
</script>

<template>
  <div>
    <h1 class="text-h4 font-weight-bold mb-1">{{ t('reminders.settings.title') }}</h1>
    <p class="text-body-2 text-medium-emphasis mb-4">{{ t('reminders.settings.subtitle') }}</p>

    <v-progress-linear v-if="loading" indeterminate class="mb-2" />
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" data-testid="reminder-settings-error">{{ error }}</v-alert>

    <template v-if="settings">
      <v-alert v-if="rules" type="info" variant="tonal" density="compact" class="mb-4" data-testid="reminder-settings-rules">
        {{ t('reminders.settings.rules', { from: rules.window.from, to: rules.window.to, days: rules.stale_after_days }) }}
      </v-alert>

      <v-row data-testid="reminder-settings">
        <v-col v-for="group in [{ id: 'customers', rows: customerRows }, { id: 'staff', rows: staffRows }]" :key="group.id" cols="12" md="6">
          <v-card elevation="0" border class="h-100">
            <v-card-title class="text-subtitle-1 font-weight-bold">{{ t(`reminders.settings.${group.id}`) }}</v-card-title>
            <v-card-subtitle class="text-wrap">{{ t(`reminders.settings.${group.id}Hint`) }}</v-card-subtitle>
            <v-card-text>
              <div v-for="row in group.rows" :key="row.key" class="d-flex align-center flex-wrap ga-3 py-1">
                <v-switch
                  :model-value="isOn(row)"
                  :label="t(row.label)"
                  color="primary"
                  density="compact"
                  hide-details
                  inset
                  class="flex-grow-1"
                  :disabled="!canEdit"
                  :data-testid="testId(row)"
                  @update:model-value="(on: boolean | null) => toggle(row, on)"
                />
                <v-text-field
                  v-if="row.unit && isOn(row)"
                  :model-value="value(row)"
                  :suffix="t(`reminders.settings.${row.unit}Before`)"
                  :error-messages="fieldError(row)"
                  type="number"
                  min="1"
                  :max="max(row)"
                  variant="outlined"
                  density="compact"
                  hide-details="auto"
                  style="max-width: 190px"
                  :disabled="!canEdit"
                  :data-testid="`${testId(row)}-lead`"
                  @update:model-value="(v: string) => set(row, Math.max(0, Math.round(Number(v) || 0)))"
                />
              </div>

              <template v-if="group.id === 'staff'">
                <v-divider class="my-3" />
                <v-switch
                  :model-value="draft.staff.email"
                  :label="t('reminders.settings.staffEmail')"
                  color="primary"
                  density="compact"
                  hide-details
                  inset
                  :disabled="!canEdit"
                  data-testid="reminder-staff-email"
                  @update:model-value="(on: boolean | null) => { draft.staff.email = !!on; }"
                />
              </template>
              <template v-else>
                <v-divider class="my-3" />
                <v-btn variant="text" color="primary" size="small" prepend-icon="mdi-email-edit-outline" to="/templates" data-testid="reminder-settings-templates">
                  {{ t('reminders.settings.templates') }}
                </v-btn>
              </template>
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>

      <div v-if="canEdit" class="d-flex justify-end ga-2 mt-4">
        <v-btn variant="text" :disabled="!dirty" @click="reset">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" :disabled="!dirty" data-testid="reminder-settings-save" @click="onSave">{{ t('common.actions.save') }}</v-btn>
      </div>
    </template>
  </div>
</template>
