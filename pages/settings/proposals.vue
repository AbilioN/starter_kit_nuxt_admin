<script setup lang="ts">
import { PANEL_LANGUAGES } from '~/utils/languages';
import { PAYMENT_TERMS_DEFAULTS, PROPOSAL_LIMITS, type ProposalSettings } from '~/types/proposals';

/**
 * Settings > Proposals (root docs/32 §7.5): how a new proposal starts — its
 * number prefix, how long it stays valid, the payment terms and the terms
 * text, one tab per enabled language. A proposal copies these when it is
 * made; changing them never changes a proposal already made.
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t } = useI18n();
const { hasPermission } = usePermissions();
const notification = useNotification();
const { settings, loading, saving, error, fieldErrors, load, save } = useProposalSettings();
const languages = useTenantLocales();

const canEdit = computed(() => hasPermission('setting-update'));

const draft = reactive<ProposalSettings>({
  number_prefix: '',
  default_validity_days: 15,
  default_payment_terms: { ...PAYMENT_TERMS_DEFAULTS },
  default_terms: {},
});

const reset = () => {
  if (!settings.value) return;
  draft.number_prefix = settings.value.number_prefix;
  draft.default_validity_days = settings.value.default_validity_days;
  draft.default_payment_terms = { ...settings.value.default_payment_terms };
  draft.default_terms = { ...settings.value.default_terms };
};

const dirty = computed(() => !!settings.value && JSON.stringify(draft) !== JSON.stringify({
  number_prefix: settings.value.number_prefix,
  default_validity_days: settings.value.default_validity_days,
  default_payment_terms: settings.value.default_payment_terms,
  default_terms: settings.value.default_terms,
}));

/** One tab per enabled language, the default first. */
const tabs = computed(() => {
  const enabled = languages.enabled.value.length ? languages.enabled.value : [languages.defaultLocale.value || 'en'];
  const ordered = [languages.defaultLocale.value, ...enabled.filter(c => c !== languages.defaultLocale.value)].filter(Boolean);
  return ordered.map(code => ({ code, label: PANEL_LANGUAGES.find(l => l.code === code)?.label ?? code }));
});
const tab = ref<string | null>(null);
watch(tabs, (next) => { if (!tab.value || !next.some(x => x.code === tab.value)) tab.value = next[0]?.code ?? null; }, { immediate: true });

const fieldError = (key: string) => fieldErrors.value[key]?.[0] ?? undefined;

const onSave = async () => {
  if (await save(draft)) {
    reset();
    notification.success(t('proposals.settings.saved'));
  }
};

onMounted(async () => {
  await Promise.all([load(), languages.load()]);
  reset();
});
</script>

<template>
  <div>
    <h1 class="text-h4 font-weight-bold mb-1">{{ t('proposals.settings.title') }}</h1>
    <p class="text-body-2 text-medium-emphasis mb-4">{{ t('proposals.settings.subtitle') }}</p>

    <v-progress-linear v-if="loading" indeterminate class="mb-2" />
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" data-testid="proposal-settings-error">{{ error }}</v-alert>

    <v-card v-if="settings" elevation="0" border data-testid="proposal-settings">
      <v-card-text>
        <v-row dense>
          <v-col cols="12" sm="6" md="4">
            <v-text-field
              v-model="draft.number_prefix"
              :label="t('proposals.settings.prefix')"
              :hint="t('proposals.settings.prefixHint', { example: `${draft.number_prefix || 'P'}-${new Date().getFullYear()}-0001` })"
              persistent-hint
              :counter="PROPOSAL_LIMITS.prefix"
              :error-messages="fieldError('number_prefix')"
              variant="outlined"
              density="compact"
              :disabled="!canEdit"
              data-testid="proposal-settings-prefix"
            />
          </v-col>
          <v-col cols="12" sm="6" md="4">
            <v-text-field
              v-model.number="draft.default_validity_days"
              :label="t('proposals.settings.validity')"
              :suffix="t('proposals.settings.days')"
              :error-messages="fieldError('default_validity_days')"
              type="number"
              min="1"
              variant="outlined"
              density="compact"
              :disabled="!canEdit"
              data-testid="proposal-settings-validity"
            />
          </v-col>
        </v-row>

        <div class="text-subtitle-1 mt-4 mb-2">{{ t('proposals.paymentTerms.title') }}</div>
        <v-row dense>
          <v-col cols="6" md="3">
            <v-text-field v-model.number="draft.default_payment_terms.deposit_percent" :label="t('proposals.paymentTerms.depositPercent')" :error-messages="fieldError('default_payment_terms.deposit_percent')" type="number" min="0" max="100" suffix="%" variant="outlined" density="compact" :disabled="!canEdit" data-testid="proposal-settings-deposit-percent" />
          </v-col>
          <v-col cols="6" md="3">
            <v-text-field v-model.number="draft.default_payment_terms.deposit_due_days" :label="t('proposals.paymentTerms.depositDueDays')" :error-messages="fieldError('default_payment_terms.deposit_due_days')" type="number" min="0" max="60" variant="outlined" density="compact" :disabled="!canEdit" data-testid="proposal-settings-deposit-days" />
          </v-col>
          <v-col cols="6" md="3">
            <v-text-field v-model.number="draft.default_payment_terms.instalments" :label="t('proposals.paymentTerms.instalments')" :error-messages="fieldError('default_payment_terms.instalments')" type="number" min="0" max="12" variant="outlined" density="compact" :disabled="!canEdit" data-testid="proposal-settings-instalments" />
          </v-col>
          <v-col cols="6" md="3">
            <v-text-field v-model.number="draft.default_payment_terms.balance_due_days_before" :label="t('proposals.paymentTerms.balanceDaysBefore')" :error-messages="fieldError('default_payment_terms.balance_due_days_before')" type="number" min="0" max="365" variant="outlined" density="compact" :disabled="!canEdit" data-testid="proposal-settings-balance-days" />
          </v-col>
        </v-row>

        <div class="text-subtitle-1 mt-4 mb-1">{{ t('proposals.settings.terms') }}</div>
        <p class="text-body-2 text-medium-emphasis mb-2">{{ t('proposals.settings.termsHint') }}</p>
        <v-tabs v-model="tab" density="compact" class="mb-2">
          <v-tab
            v-for="lang in tabs"
            :key="lang.code"
            :value="lang.code"
            :data-testid="`proposal-settings-lang-${lang.code}`"
            :data-missing="(draft.default_terms[lang.code] ?? '').trim() === '' ? 'true' : 'false'"
          >
            {{ lang.label }}
            <v-icon v-if="(draft.default_terms[lang.code] ?? '').trim() === ''" size="x-small" color="warning" class="ml-1">mdi-alert-circle-outline</v-icon>
          </v-tab>
        </v-tabs>
        <v-textarea
          v-if="tab"
          :key="tab"
          :model-value="draft.default_terms[tab] ?? ''"
          :error-messages="fieldError(`default_terms.${tab}`)"
          rows="10"
          auto-grow
          variant="outlined"
          density="compact"
          :disabled="!canEdit"
          data-testid="proposal-settings-terms"
          @update:model-value="(v: string) => { if (tab) draft.default_terms[tab] = v; }"
        />
      </v-card-text>
      <v-card-actions v-if="canEdit">
        <v-spacer />
        <v-btn variant="text" :disabled="!dirty" @click="reset">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="saving" :disabled="!dirty" data-testid="proposal-settings-save" @click="onSave">{{ t('common.actions.save') }}</v-btn>
      </v-card-actions>
    </v-card>
  </div>
</template>
