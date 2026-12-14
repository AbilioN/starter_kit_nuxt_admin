<script setup lang="ts">
import type { LeadForm } from '~/types/leadForms';
import { formatDateTime } from '~/utils/crm';
import { PANEL_LANGUAGES } from '~/utils/languages';

/**
 * Settings > Lead forms (root docs/35 §5): the forms the tenant puts on its
 * own website. Each opens contacts and deals; the editor holds its fields,
 * texts and the snippets to share.
 *
 * The help corpus (backend resources/help/en/lead-forms.md) names this screen.
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, locale } = useI18n();
const router = useRouter();
const notification = useNotification();
const { forms, loading, error, load, setActive } = useLeadForms();

const languageLabel = (code: string) => PANEL_LANGUAGES.find(l => l.code === code)?.label ?? code.toUpperCase();

const toggle = async (form: LeadForm) => {
  const next = !form.is_active;
  if (await setActive(form, next)) notification.success(t(next ? 'leadForms.list.turnedOn' : 'leadForms.list.turnedOff', { name: form.name }));
};

onMounted(load);
</script>

<template>
  <div class="pb-16">
    <div class="d-flex align-start flex-wrap ga-2 mb-4">
      <div>
        <h1 class="text-h4 font-weight-bold">{{ t('leadForms.list.title') }}</h1>
        <p class="text-body-1 text-medium-emphasis mb-0">{{ t('leadForms.list.subtitle') }}</p>
      </div>
      <v-spacer />
      <v-btn color="primary" variant="flat" prepend-icon="mdi-plus" to="/settings/lead-forms/new" data-testid="lead-form-new">{{ t('leadForms.list.new') }}</v-btn>
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable @click:close="error = null">{{ error }}</v-alert>
    <v-progress-linear v-if="loading && !forms.length" indeterminate class="mb-2" />

    <v-card elevation="0" border>
      <v-table v-if="forms.length" density="comfortable" data-testid="lead-form-list">
        <thead>
          <tr>
            <th>{{ t('leadForms.list.columns.name') }}</th>
            <th>{{ t('leadForms.list.columns.language') }}</th>
            <th>{{ t('leadForms.list.columns.pipeline') }}</th>
            <th>{{ t('leadForms.list.columns.responsible') }}</th>
            <th class="text-end">{{ t('leadForms.list.columns.leads') }}</th>
            <th>{{ t('leadForms.list.columns.last') }}</th>
            <th class="text-end">{{ t('leadForms.list.columns.active') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="form in forms"
            :key="form.id"
            class="lead-form-row"
            :class="{ 'text-medium-emphasis': !form.is_active }"
            :data-testid="`lead-form-row-${form.name}`"
            @click="router.push(`/settings/lead-forms/${form.id}`)"
          >
            <td class="font-weight-medium">{{ form.name }}</td>
            <td>{{ languageLabel(form.locale) }}</td>
            <td>{{ form.pipeline?.name ?? t('leadForms.list.defaultPipeline') }}</td>
            <td>{{ form.assigned_admin?.name ?? t('leadForms.list.nobody') }}</td>
            <td class="text-end" data-testid="lead-form-count">{{ form.submissions_count }}</td>
            <td>{{ form.last_submission_at ? formatDateTime(form.last_submission_at, locale) : '—' }}</td>
            <td class="text-end" @click.stop>
              <v-switch
                :model-value="form.is_active"
                color="primary"
                density="compact"
                hide-details
                inset
                class="d-inline-flex"
                :aria-label="t('leadForms.list.columns.active')"
                @update:model-value="toggle(form)"
              />
            </td>
          </tr>
        </tbody>
      </v-table>
      <v-card-text v-else-if="!loading" class="text-center text-medium-emphasis py-8" data-testid="lead-form-empty">
        {{ t('leadForms.list.empty') }}
      </v-card-text>
    </v-card>
  </div>
</template>

<style scoped>
.lead-form-row { cursor: pointer; }
</style>
