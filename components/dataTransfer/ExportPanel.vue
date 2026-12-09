<script setup lang="ts">
import { TRANSFER_HOSTS } from '~/services/DataTransferService';
import type { ExportRecord, TransferHost } from '~/types/data-transfer';

/**
 * Exports (CRM roadmap 3.2). The file holds only what this reader may read
 * (the server leaves the rest out and says how many), is a password-protected
 * zip, belongs to whoever asked for it, and expires.
 */
const { t, locale } = useI18n();
const { can } = usePermissions();
const { exports, columns, loading, submitting, error, fieldErrors, load, loadColumns, request, download, dispose } = useDataExports();
const vocabulary = useAgendaVocabulary();
const notify = useNotification();

const exportableHosts = computed(() => TRANSFER_HOSTS.filter(h => can(h.read)));
const host = ref<TransferHost | null>(null);
const selected = ref<string[]>([]);
const format = ref<'xlsx' | 'csv'>('xlsx');
const password = ref('');
const passwordConfirmation = ref('');
const showPassword = ref(false);

const filters = reactive({
  search: '',
  verified: null as boolean | null,
  from: '',
  to: '',
  type_id: null as string | null,
  status_id: null as string | null,
  onlyMine: false,
});

onMounted(async () => {
  await load();
  if (!host.value && exportableHosts.value.length) host.value = exportableHosts.value[0].key;
});
onBeforeUnmount(dispose);

watch(host, async key => {
  if (!key) return;
  await loadColumns(key);
  selected.value = columns.value.map(c => c.key);
  if (key === 'appointments') vocabulary.load().catch(() => { /* filters stay empty */ });
});

const filtersFor = (key: TransferHost): Record<string, unknown> => {
  if (key === 'users') return { search: filters.search, verified: filters.verified };
  if (key === 'contacts') return { search: filters.search, assigned_admin_ids: filters.onlyMine ? ['me'] : [] };
  return {
    from: filters.from,
    to: filters.to,
    type_id: filters.type_id,
    status_id: filters.status_id,
    assigned_admin_ids: filters.onlyMine ? ['me'] : [],
  };
};

const passwordMismatch = computed(() => passwordConfirmation.value !== '' && password.value !== passwordConfirmation.value);
const canSubmit = computed(() => !!host.value && selected.value.length > 0 && password.value.length >= 8 && password.value === passwordConfirmation.value);

const submit = async () => {
  if (!host.value || !canSubmit.value) return;
  const ok = await request({
    host: host.value,
    columns: selected.value,
    format: format.value,
    filters: filtersFor(host.value),
    password: password.value,
    password_confirmation: passwordConfirmation.value,
  });
  if (ok) {
    // The password is not kept here either.
    password.value = '';
    passwordConfirmation.value = '';
    notify.success(t('dataTransfer.export.started'));
  }
};

const clearError = () => { error.value = null; };
const fieldError = (key: string) => fieldErrors.value[key] ?? [];
const filterErrors = computed(() => Object.entries(fieldErrors.value).filter(([k]) => k.startsWith('filters.')).flatMap(([, m]) => m));

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString(locale.value) : '—');
const formatSize = (bytes: number | null) => (bytes === null ? '' : bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

const isDownloadable = (e: ExportRecord) => e.state === 'ready' && (!e.expires_at || new Date(e.expires_at) > new Date());

const stateColor = (state: string) => ({ ready: 'success', failed: 'error', expired: 'grey' }[state] ?? 'warning');
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable @click:close="clearError">
      {{ error }}
      <ul v-if="filterErrors.length" class="mt-2 ml-4">
        <li v-for="(message, i) in filterErrors" :key="i">{{ message }}</li>
      </ul>
    </v-alert>

    <v-card variant="outlined" class="mb-6" data-testid="export-form">
      <v-card-item>
        <v-card-title>{{ t('dataTransfer.export.newTitle') }}</v-card-title>
      </v-card-item>
      <v-card-text>
        <v-row>
          <v-col cols="12" md="4">
            <v-select
              v-model="host"
              :items="exportableHosts.map(h => ({ title: t(`dataTransfer.hosts.${h.key}`), value: h.key }))"
              :label="t('dataTransfer.export.entity')"
              variant="outlined"
              density="comfortable"
              hide-details
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-select
              v-model="format"
              :items="(['xlsx', 'csv'] as const).map(v => ({ title: t(`dataTransfer.export.formats.${v}`), value: v }))"
              :label="t('dataTransfer.export.format')"
              variant="outlined"
              density="comfortable"
              hide-details
            />
          </v-col>
        </v-row>

        <!-- Columns -->
        <div class="d-flex align-center mt-5 mb-1">
          <h4 class="text-subtitle-2 font-weight-bold">{{ t('dataTransfer.export.columns') }}</h4>
          <v-spacer />
          <v-btn size="small" variant="text" @click="selected = columns.map(c => c.key)">{{ t('dataTransfer.export.selectAll') }}</v-btn>
          <v-btn size="small" variant="text" @click="selected = []">{{ t('dataTransfer.export.selectNone') }}</v-btn>
        </div>
        <div class="d-flex flex-wrap" data-testid="export-columns">
          <v-checkbox
            v-for="column in columns"
            :key="column.key"
            v-model="selected"
            :value="column.key"
            :label="column.label"
            density="compact"
            hide-details
            class="mr-4"
            style="flex: 0 0 auto"
          />
        </div>
        <p v-if="fieldError('columns').length" class="text-error text-body-2">{{ fieldError('columns').join(' ') }}</p>

        <!-- Filters -->
        <h4 class="text-subtitle-2 font-weight-bold mt-5 mb-2">{{ t('dataTransfer.export.filters') }}</h4>
        <v-row v-if="host === 'users'">
          <v-col cols="12" md="6">
            <v-text-field v-model="filters.search" :label="t('dataTransfer.export.search')" variant="outlined" density="compact" hide-details clearable />
          </v-col>
          <v-col cols="12" md="3">
            <v-select
              v-model="filters.verified"
              :items="[{ title: t('dataTransfer.export.any'), value: null }, { title: t('dataTransfer.export.yes'), value: true }, { title: t('dataTransfer.export.no'), value: false }]"
              :label="t('dataTransfer.export.verified')"
              variant="outlined"
              density="compact"
              hide-details
            />
          </v-col>
        </v-row>
        <v-row v-else-if="host === 'contacts'">
          <v-col cols="12" md="6">
            <v-text-field v-model="filters.search" :label="t('dataTransfer.export.searchContacts')" variant="outlined" density="compact" hide-details clearable />
          </v-col>
          <v-col cols="12" md="6">
            <v-switch v-model="filters.onlyMine" :label="t('dataTransfer.export.onlyMyContacts')" color="primary" density="compact" hide-details inset />
          </v-col>
        </v-row>
        <v-row v-else-if="host === 'appointments'">
          <v-col cols="6" md="3">
            <v-text-field v-model="filters.from" type="date" :label="t('dataTransfer.export.from')" variant="outlined" density="compact" hide-details />
          </v-col>
          <v-col cols="6" md="3">
            <v-text-field v-model="filters.to" type="date" :label="t('dataTransfer.export.to')" variant="outlined" density="compact" hide-details />
          </v-col>
          <v-col cols="6" md="3">
            <v-select
              v-model="filters.type_id"
              :items="[{ title: t('dataTransfer.export.any'), value: null }, ...vocabulary.types.value.map(v => ({ title: v.label, value: v.id }))]"
              :label="t('dataTransfer.export.type')"
              variant="outlined"
              density="compact"
              hide-details
            />
          </v-col>
          <v-col cols="6" md="3">
            <v-select
              v-model="filters.status_id"
              :items="[{ title: t('dataTransfer.export.any'), value: null }, ...vocabulary.statuses.value.map(v => ({ title: v.label, value: v.id }))]"
              :label="t('dataTransfer.export.status')"
              variant="outlined"
              density="compact"
              hide-details
            />
          </v-col>
          <v-col cols="12">
            <v-switch v-model="filters.onlyMine" :label="t('dataTransfer.export.onlyMine')" color="primary" density="compact" hide-details inset />
          </v-col>
        </v-row>

        <!-- Password -->
        <v-row class="mt-3">
          <v-col cols="12" md="6">
            <v-text-field
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              :label="t('dataTransfer.export.password')"
              :hint="t('dataTransfer.export.passwordHint')"
              :error-messages="fieldError('password')"
              :append-inner-icon="showPassword ? 'mdi-eye-off' : 'mdi-eye'"
              persistent-hint
              autocomplete="new-password"
              variant="outlined"
              density="comfortable"
              data-testid="export-password"
              @click:append-inner="showPassword = !showPassword"
            />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field
              v-model="passwordConfirmation"
              :type="showPassword ? 'text' : 'password'"
              :label="t('dataTransfer.export.passwordConfirm')"
              :error-messages="passwordMismatch ? [t('dataTransfer.export.passwordMismatch')] : []"
              autocomplete="new-password"
              variant="outlined"
              density="comfortable"
              data-testid="export-password-confirmation"
            />
          </v-col>
        </v-row>

        <v-alert type="info" variant="tonal" density="compact" class="mt-2" icon="mdi-folder-lock-outline">
          {{ t('dataTransfer.export.zipHint') }}
        </v-alert>
        <p class="text-caption text-medium-emphasis mt-2">{{ t('dataTransfer.export.auditNote') }}</p>

        <div class="d-flex justify-end mt-2">
          <v-btn color="primary" :disabled="!canSubmit" :loading="submitting" data-testid="export-submit" @click="submit">
            {{ t('dataTransfer.export.submit') }}
          </v-btn>
        </div>
      </v-card-text>
    </v-card>

    <!-- My exports -->
    <h3 class="text-h6 mb-3">{{ t('dataTransfer.export.listTitle') }}</h3>
    <v-card variant="outlined">
      <v-progress-linear v-if="loading" indeterminate color="primary" />
      <v-list v-if="exports.length" lines="two" data-testid="export-list">
        <v-list-item v-for="item in exports" :key="item.id">
          <v-list-item-title>
            {{ t(`dataTransfer.hosts.${item.host}`) }} · {{ item.format.toUpperCase() }}
            <v-chip size="x-small" :color="stateColor(item.state)" variant="tonal" class="ml-2">{{ t(`dataTransfer.states.${item.state}`) }}</v-chip>
          </v-list-item-title>
          <v-list-item-subtitle>
            {{ formatDate(item.created_at) }}
            <template v-if="item.state === 'ready'">
              · {{ t('dataTransfer.export.rows', { count: item.row_count }, item.row_count) }} · {{ formatSize(item.size_bytes) }}
              · {{ t('dataTransfer.export.expires', { date: formatDate(item.expires_at) }) }}
              <template v-if="item.download_count"> · {{ t('dataTransfer.export.downloads', { count: item.download_count }, item.download_count) }}</template>
            </template>
            <template v-else-if="item.progress"> · {{ t('dataTransfer.export.building', item.progress) }}</template>
            <template v-else-if="item.error_message"> · {{ item.error_message }}</template>
          </v-list-item-subtitle>
          <div v-if="item.withheld_count" class="text-caption text-warning mt-1">
            {{ t('dataTransfer.export.withheld', { count: item.withheld_count }, item.withheld_count) }}
          </div>
          <template #append>
            <v-progress-circular v-if="item.state === 'queued' || item.state === 'building'" indeterminate size="20" width="2" color="primary" />
            <v-btn v-else-if="isDownloadable(item)" color="primary" variant="tonal" size="small" prepend-icon="mdi-download" @click="download(item)">
              {{ t('dataTransfer.export.download') }}
            </v-btn>
          </template>
        </v-list-item>
      </v-list>
      <div v-else-if="!loading" class="text-center text-medium-emphasis py-6">{{ t('dataTransfer.export.listEmpty') }}</div>
    </v-card>
  </div>
</template>
