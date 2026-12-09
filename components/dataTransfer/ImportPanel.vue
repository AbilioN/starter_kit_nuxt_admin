<script setup lang="ts">
import { TRANSFER_HOSTS } from '~/services/DataTransferService';
import type { DateOrder, DecimalSeparator, ImportDetail, ImportSummary, ImportTarget, TransferHost } from '~/types/data-transfer';

/**
 * The import wizard (CRM roadmap 3.1): upload → match columns → check → import,
 * and the shared history, from which an import is undone.
 *
 * Every step after the upload is a queued job on the server; this component
 * only ever shows what the server says the import's state is, and the
 * composable polls while that state is a working one.
 */
const { t, locale } = useI18n();
const { can, isSuperAdmin } = usePermissions();
const { user } = useAuth();

const {
  current, history, pagination, loadingHistory, busy, error, fieldErrors,
  loadHistory, upload, open, dryRun, run, undo, reset, dispose,
} = useDataImports();

onMounted(() => loadHistory());

const clearError = () => { error.value = null; };
onBeforeUnmount(dispose);

// ── Step 1: upload ───────────────────────────────────────────────────────────

const importableHosts = computed(() => TRANSFER_HOSTS.filter(h => can(h.create)));
const host = ref<TransferHost | null>(null);
const file = ref<File[] | File | null>(null);

watch(importableHosts, list => {
  if (!host.value && list.length > 0) host.value = list[0].key;
}, { immediate: true });

const chosenFile = computed<File | null>(() => (Array.isArray(file.value) ? file.value[0] ?? null : file.value));

const startUpload = async () => {
  if (!host.value || !chosenFile.value) return;
  if (await upload(host.value, chosenFile.value)) file.value = null;
};

// ── Step 2: matching ─────────────────────────────────────────────────────────

const mapping = reactive<Record<string, string>>({});
const dateOrder = ref<DateOrder>('dmy');
const decimal = ref<DecimalSeparator>('comma');
const defaults = reactive<Record<string, string | null>>({});
/** "Change the matching" on a checked import goes back to the table. */
const editing = ref(false);

const resetForm = (detail: ImportDetail) => {
  Object.keys(mapping).forEach(k => delete mapping[k]);
  detail.columns.forEach((_, i) => { mapping[String(i)] = detail.mapping?.[String(i)] ?? ''; });
  dateOrder.value = detail.options.date_order;
  decimal.value = detail.options.decimal;
  Object.keys(defaults).forEach(k => delete defaults[k]);
  Object.entries(detail.options.defaults ?? {}).forEach(([k, v]) => { defaults[k] = v; });
};

// Only when another import is opened, or when one first reaches the table:
// a poll must never overwrite what the person is choosing.
watch(() => [current.value?.id, current.value?.columns?.length] as const, () => {
  if (current.value && current.value.columns?.length) resetForm(current.value as ImportDetail);
  editing.value = false;
});

const targets = computed<readonly ImportTarget[]>(() => current.value?.targets ?? []);
const mappedKeys = computed(() => new Set(Object.values(mapping).filter(Boolean)));

const targetItems = computed(() => [
  { title: t('dataTransfer.import.ignore'), value: '' },
  ...targets.value.map(tg => ({
    title: tg.required ? `${tg.label} (${t('dataTransfer.import.required')})` : tg.label,
    value: tg.key,
  })),
]);

/** A field already taken by another column is not offered twice. */
const itemPropsFor = (column: string) => (item: { value: string }) => ({
  disabled: item.value !== '' && mappedKeys.value.has(item.value) && mapping[column] !== item.value,
});

const unmappedDefaultable = computed(() => targets.value.filter(tg => tg.defaultable && !mappedKeys.value.has(tg.key)));

const missingRequired = computed(() => targets.value.filter(tg =>
  tg.required && !mappedKeys.value.has(tg.key) && !(tg.defaultable && defaults[tg.key]),
));

const sampleFor = (index: number): string => (current.value?.sample ?? [])
  .map(row => row.cells[index])
  .filter(v => v !== null && v !== undefined && String(v).trim() !== '')
  .slice(0, 3)
  .map(v => String(v))
  .join(' · ');

const check = async () => {
  const ok = await dryRun({ ...mapping }, {
    date_order: dateOrder.value,
    decimal: decimal.value,
    defaults: Object.fromEntries(Object.entries(defaults).filter(([, v]) => !!v)) as Record<string, string>,
  });
  if (ok) editing.value = false;
};

const mappingError = (column: string) => fieldErrors.value[`mapping.${column}`] ?? [];
const generalErrors = computed(() => Object.entries(fieldErrors.value)
  .filter(([key]) => !/^mapping\.\d+$/.test(key))
  .flatMap(([, messages]) => messages));

// ── Where we are ─────────────────────────────────────────────────────────────

const step = computed(() => {
  const state = current.value?.state;
  if (!state) return 'upload';
  if (state === 'validated' && editing.value) return 'mapping';
  return state;
});

const progress = computed(() => {
  const c = current.value;
  if (!c || !c.total_rows) return 0;
  return Math.min(100, Math.round((c.processed_rows / c.total_rows) * 100));
});

const hostDef = (key: TransferHost) => TRANSFER_HOSTS.find(h => h.key === key)!;

// ── Undo ─────────────────────────────────────────────────────────────────────

const undoTarget = ref<ImportSummary | ImportDetail | null>(null);

const canUndo = (item: ImportSummary | ImportDetail) =>
  (item.state === 'completed' || (item.state === 'failed' && item.created_count > 0))
  && item.created_count > 0
  && can(hostDef(item.host).remove);

const confirmUndo = async () => {
  if (!undoTarget.value) return;
  const id = undoTarget.value.id;
  undoTarget.value = null;
  await undo(id);
};

// ── History ──────────────────────────────────────────────────────────────────

const canOpen = (item: ImportSummary) => isSuperAdmin.value || item.created_by?.id === user.value?.id;

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleString(locale.value) : '—');

const stateColor = (state: string) => ({
  completed: 'success', undone: 'secondary', failed: 'error', expired: 'grey',
  validated: 'info', mapping: 'info',
}[state] ?? 'warning');

const resultText = (item: ImportSummary) => {
  if (item.state === 'undone' && item.undo_summary) return t('dataTransfer.import.undoSummary', item.undo_summary);
  if (item.created_count > 0) return t('dataTransfer.import.resultCreated', { count: item.created_count });
  if (item.state === 'validated') return t('dataTransfer.import.resultChecked', { valid: item.valid_count, errors: item.error_count });
  return '';
};

const startOver = () => {
  reset();
  editing.value = false;
};
</script>

<template>
  <div>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable @click:close="clearError">
      {{ error }}
      <ul v-if="generalErrors.length" class="mt-2 ml-4">
        <li v-for="(message, i) in generalErrors" :key="i">{{ message }}</li>
      </ul>
    </v-alert>

    <v-card variant="outlined" class="mb-6" data-testid="import-wizard">
      <v-card-item>
        <v-card-title>
          {{ t('dataTransfer.import.newTitle') }}
          <span v-if="current" class="text-medium-emphasis text-body-2 ml-2">
            {{ current.original_name }} · {{ t(`dataTransfer.hosts.${current.host}`) }}
          </span>
        </v-card-title>
      </v-card-item>

      <v-card-text>
        <!-- 1. Upload -->
        <template v-if="step === 'upload'">
          <v-row>
            <v-col cols="12" md="4">
              <v-select
                v-model="host"
                :items="importableHosts.map(h => ({ title: t(`dataTransfer.hosts.${h.key}`), value: h.key }))"
                :label="t('dataTransfer.import.entity')"
                variant="outlined"
                density="comfortable"
                hide-details
              />
            </v-col>
            <v-col cols="12" md="8">
              <v-file-input
                v-model="file"
                :label="t('dataTransfer.import.file')"
                :hint="t('dataTransfer.import.fileHint')"
                persistent-hint
                accept=".csv,.xlsx,.txt"
                prepend-icon=""
                prepend-inner-icon="mdi-file-table-outline"
                variant="outlined"
                density="comfortable"
                data-testid="import-file"
              />
            </v-col>
          </v-row>
          <div class="d-flex justify-end mt-2">
            <v-btn color="primary" :disabled="!host || !chosenFile" :loading="busy" data-testid="import-upload" @click="startUpload">
              {{ t('dataTransfer.import.upload') }}
            </v-btn>
          </div>
        </template>

        <!-- Working states -->
        <template v-else-if="step === 'analysing'">
          <p class="mb-2">{{ t('dataTransfer.import.analysing') }}</p>
          <v-progress-linear indeterminate color="primary" />
        </template>

        <template v-else-if="step === 'validating' || step === 'importing'">
          <p class="mb-2">
            {{ t(step === 'validating' ? 'dataTransfer.import.checking' : 'dataTransfer.import.importing', { done: current!.processed_rows, total: current!.total_rows }) }}
          </p>
          <v-progress-linear :model-value="progress" color="primary" height="8" rounded />
        </template>

        <template v-else-if="step === 'undoing'">
          <p class="mb-2">{{ t('dataTransfer.import.undoing') }}</p>
          <v-progress-linear indeterminate color="warning" />
        </template>

        <!-- 2. Matching -->
        <template v-else-if="step === 'mapping'">
          <h3 class="text-subtitle-1 font-weight-bold mb-1">{{ t('dataTransfer.import.mappingTitle') }}</h3>
          <p class="text-body-2 text-medium-emphasis mb-3">{{ t('dataTransfer.import.mappingHint') }}</p>
          <v-alert v-if="current!.mapping_is_suggestion" type="info" variant="tonal" density="compact" class="mb-3">
            {{ t('dataTransfer.import.suggestion') }}
          </v-alert>

          <v-table density="comfortable" class="mb-4" data-testid="import-mapping">
            <thead>
              <tr>
                <th>{{ t('dataTransfer.import.fileColumn') }}</th>
                <th>{{ t('dataTransfer.import.sample') }}</th>
                <th style="min-width: 260px">{{ t('dataTransfer.import.target') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(column, index) in current!.columns" :key="index">
                <td class="font-weight-medium">{{ column }}</td>
                <td class="text-medium-emphasis text-truncate" style="max-width: 320px">{{ sampleFor(index) }}</td>
                <td class="py-2">
                  <v-select
                    v-model="mapping[String(index)]"
                    :items="targetItems"
                    :item-props="itemPropsFor(String(index))"
                    :error-messages="mappingError(String(index))"
                    variant="outlined"
                    density="compact"
                    hide-details="auto"
                  />
                </td>
              </tr>
            </tbody>
          </v-table>

          <template v-if="unmappedDefaultable.length">
            <h4 class="text-subtitle-2 font-weight-bold mb-1">{{ t('dataTransfer.import.defaultsTitle') }}</h4>
            <p class="text-body-2 text-medium-emphasis mb-2">{{ t('dataTransfer.import.defaultHint') }}</p>
            <v-row class="mb-2">
              <v-col v-for="target in unmappedDefaultable" :key="target.key" cols="12" md="4">
                <v-select
                  v-model="defaults[target.key]"
                  :items="(current!.default_choices[target.key] ?? []).map(c => ({ title: c.label, value: c.id }))"
                  :label="target.label"
                  :error-messages="fieldErrors[`options.defaults.${target.key}`] ?? []"
                  clearable
                  variant="outlined"
                  density="compact"
                  hide-details="auto"
                />
              </v-col>
            </v-row>
          </template>

          <v-row>
            <v-col cols="12" md="6">
              <v-select
                v-model="dateOrder"
                :items="(['dmy', 'mdy', 'ymd'] as const).map(v => ({ title: t(`dataTransfer.import.dateOrders.${v}`), value: v }))"
                :label="t('dataTransfer.import.dateOrder')"
                variant="outlined"
                density="compact"
                hide-details
              />
            </v-col>
            <v-col cols="12" md="6">
              <v-select
                v-model="decimal"
                :items="(['comma', 'dot'] as const).map(v => ({ title: t(`dataTransfer.import.decimals.${v}`), value: v }))"
                :label="t('dataTransfer.import.decimal')"
                variant="outlined"
                density="compact"
                hide-details
              />
            </v-col>
          </v-row>

          <v-alert v-if="missingRequired.length" type="warning" variant="tonal" density="compact" class="mt-4">
            {{ t('dataTransfer.import.missingRequired', { fields: missingRequired.map(m => m.label).join(', ') }) }}
          </v-alert>

          <div class="d-flex justify-space-between mt-4">
            <v-btn variant="text" @click="startOver">{{ t('dataTransfer.import.startOver') }}</v-btn>
            <v-btn color="primary" :disabled="missingRequired.length > 0" :loading="busy" data-testid="import-check" @click="check">
              {{ t('dataTransfer.import.check') }}
            </v-btn>
          </div>
        </template>

        <!-- 3. Checked -->
        <template v-else-if="step === 'validated'">
          <h3 class="text-subtitle-1 font-weight-bold mb-3">{{ t('dataTransfer.import.checkedTitle') }}</h3>
          <div class="d-flex flex-wrap ga-3 mb-3">
            <v-chip color="success" variant="tonal" prepend-icon="mdi-check-circle-outline">
              {{ t('dataTransfer.import.readyRows', { count: current!.valid_count }, current!.valid_count) }}
            </v-chip>
            <v-chip v-if="current!.error_count" color="error" variant="tonal" prepend-icon="mdi-alert-circle-outline">
              {{ t('dataTransfer.import.errorRows', { count: current!.error_count }, current!.error_count) }}
            </v-chip>
          </div>
          <p class="text-body-2 text-medium-emphasis mb-3">{{ t('dataTransfer.import.nothingWritten') }}</p>

          <v-alert v-for="(warning, i) in current!.warnings" :key="i" type="warning" variant="tonal" density="compact" class="mb-3">
            {{ warning }}
          </v-alert>

          <template v-if="current!.errors_preview.length">
            <v-table density="compact" class="mb-2" data-testid="import-errors">
              <tbody>
                <tr v-for="row in current!.errors_preview" :key="row.line">
                  <td class="text-no-wrap font-weight-medium" style="width: 1%">{{ t('dataTransfer.import.line', { line: row.line }) }}</td>
                  <td>{{ row.errors.join(' ') }}</td>
                </tr>
              </tbody>
            </v-table>
            <p class="text-body-2 text-medium-emphasis">
              <template v-if="current!.error_count > current!.errors_preview.length">
                {{ t('dataTransfer.import.moreErrors', { shown: current!.errors_preview.length }) }}
              </template>
              {{ t('dataTransfer.import.fixHint') }}
            </p>
          </template>

          <div class="d-flex justify-space-between mt-4">
            <v-btn variant="text" @click="editing = true">{{ t('dataTransfer.import.backToMapping') }}</v-btn>
            <v-btn color="primary" :disabled="current!.valid_count === 0" :loading="busy" data-testid="import-run" @click="run">
              {{ t('dataTransfer.import.importRows', { count: current!.valid_count }, current!.valid_count) }}
            </v-btn>
          </div>
        </template>

        <!-- 4. Done -->
        <template v-else-if="step === 'completed'">
          <v-alert type="success" variant="tonal" class="mb-3" :title="t('dataTransfer.import.completedTitle')">
            {{ t('dataTransfer.import.created', { count: current!.created_count }, current!.created_count) }}
            <template v-if="current!.error_count"> · {{ t('dataTransfer.import.skipped', { count: current!.error_count }, current!.error_count) }}</template>
          </v-alert>
          <template v-if="current!.errors_preview.length">
            <v-table density="compact" class="mb-2">
              <tbody>
                <tr v-for="row in current!.errors_preview" :key="row.line">
                  <td class="text-no-wrap font-weight-medium" style="width: 1%">{{ t('dataTransfer.import.line', { line: row.line }) }}</td>
                  <td>{{ row.errors.join(' ') }}</td>
                </tr>
              </tbody>
            </v-table>
          </template>
          <div class="d-flex justify-space-between mt-4">
            <v-btn v-if="canUndo(current!)" color="warning" variant="tonal" prepend-icon="mdi-undo" data-testid="import-undo" @click="undoTarget = current">
              {{ t('dataTransfer.import.undo') }}
            </v-btn>
            <v-spacer />
            <v-btn color="primary" @click="startOver">{{ t('dataTransfer.import.startOver') }}</v-btn>
          </div>
        </template>

        <template v-else-if="step === 'undone'">
          <v-alert type="info" variant="tonal" class="mb-3" :title="t('dataTransfer.import.undoneTitle')">
            <template v-if="current!.undo_summary">{{ t('dataTransfer.import.undoSummary', current!.undo_summary) }}</template>
          </v-alert>
          <div class="d-flex justify-end">
            <v-btn color="primary" @click="startOver">{{ t('dataTransfer.import.startOver') }}</v-btn>
          </div>
        </template>

        <template v-else-if="step === 'failed' || step === 'expired'">
          <v-alert type="error" variant="tonal" class="mb-3" :title="t(step === 'failed' ? 'dataTransfer.import.failedTitle' : 'dataTransfer.import.expiredTitle')">
            {{ current!.error_message }}
            <template v-if="current!.created_count"> · {{ t('dataTransfer.import.created', { count: current!.created_count }, current!.created_count) }}</template>
          </v-alert>
          <div class="d-flex justify-space-between">
            <v-btn v-if="canUndo(current!)" color="warning" variant="tonal" prepend-icon="mdi-undo" @click="undoTarget = current">
              {{ t('dataTransfer.import.undo') }}
            </v-btn>
            <v-spacer />
            <v-btn color="primary" @click="startOver">{{ t('dataTransfer.import.startOver') }}</v-btn>
          </div>
        </template>
      </v-card-text>
    </v-card>

    <!-- History -->
    <h3 class="text-h6 mb-3">{{ t('dataTransfer.import.historyTitle') }}</h3>
    <v-card variant="outlined">
      <v-progress-linear v-if="loadingHistory" indeterminate color="primary" />
      <v-table density="comfortable" data-testid="import-history">
        <thead>
          <tr>
            <th>{{ t('dataTransfer.import.cols.when') }}</th>
            <th>{{ t('dataTransfer.import.cols.file') }}</th>
            <th>{{ t('dataTransfer.import.cols.entity') }}</th>
            <th>{{ t('dataTransfer.import.cols.by') }}</th>
            <th>{{ t('dataTransfer.import.cols.state') }}</th>
            <th>{{ t('dataTransfer.import.cols.result') }}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-if="!history.length && !loadingHistory">
            <td colspan="7" class="text-center text-medium-emphasis py-6">{{ t('dataTransfer.import.historyEmpty') }}</td>
          </tr>
          <tr v-for="item in history" :key="item.id">
            <td class="text-no-wrap">{{ formatDate(item.created_at) }}</td>
            <td class="text-truncate" style="max-width: 220px">{{ item.original_name }}</td>
            <td>{{ t(`dataTransfer.hosts.${item.host}`) }}</td>
            <td>
              {{ item.created_by?.name ?? '—' }}
              <v-chip v-if="item.via_support_session" size="x-small" color="warning" variant="tonal" class="ml-1">
                {{ t('dataTransfer.import.viaSupport') }}
              </v-chip>
            </td>
            <td>
              <v-chip size="small" :color="stateColor(item.state)" variant="tonal">{{ t(`dataTransfer.states.${item.state}`) }}</v-chip>
            </td>
            <td class="text-body-2">{{ resultText(item) }}</td>
            <td class="text-right text-no-wrap">
              <v-btn v-if="canOpen(item)" size="small" variant="text" @click="open(item.id)">{{ t('dataTransfer.import.open') }}</v-btn>
              <v-btn v-if="canUndo(item)" size="small" variant="text" color="warning" prepend-icon="mdi-undo" @click="undoTarget = item">
                {{ t('dataTransfer.import.undoConfirm') }}
              </v-btn>
            </td>
          </tr>
        </tbody>
      </v-table>
      <div v-if="pagination && pagination.last_page > 1" class="d-flex justify-center py-2">
        <v-pagination
          :model-value="pagination.current_page"
          :length="pagination.last_page"
          density="compact"
          @update:model-value="loadHistory"
        />
      </div>
    </v-card>

    <!-- Undo confirmation -->
    <v-dialog :model-value="!!undoTarget" max-width="520" @update:model-value="v => { if (!v) undoTarget = null }">
      <v-card v-if="undoTarget">
        <v-card-title class="text-h6">{{ t('dataTransfer.import.undoTitle') }}</v-card-title>
        <v-card-text>
          <p class="mb-2"><strong>{{ undoTarget.original_name }}</strong> · {{ t('dataTransfer.import.created', { count: undoTarget.created_count }, undoTarget.created_count) }}</p>
          <p class="mb-2">{{ t('dataTransfer.import.undoBody') }}</p>
          <p v-if="undoTarget.host === 'users'" class="text-medium-emphasis">{{ t('dataTransfer.import.undoUsersNote') }}</p>
          <p v-else-if="undoTarget.host === 'contacts'" class="text-medium-emphasis">{{ t('dataTransfer.import.undoContactsNote') }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="undoTarget = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="warning" variant="flat" :loading="busy" data-testid="import-undo-confirm" @click="confirmUndo">
            {{ t('dataTransfer.import.undoConfirm') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
