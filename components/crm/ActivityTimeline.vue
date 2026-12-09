<script setup lang="ts">
import { CrmService } from '~/services/CrmService';
import { crmErrorMessage, formatDateTime, toLocalInput } from '~/utils/crm';
import { LOGGABLE_KINDS, type ActivityDraft, type ActivityKind, type ActivityRow } from '~/types/crm';

/**
 * A contact's (or a deal's) timeline, with a composer on top: log a call, an
 * e-mail, a meeting or a note. An entry can be changed or deleted only by the
 * person who logged it (`can_edit`); a customer's message never.
 */
const props = defineProps<{
  contactId?: string;
  dealId?: string;
  /** Whether this reader may log on it (`contact-update`, or `deal-update` on a deal). */
  canLog: boolean;
}>();

const emit = defineEmits<{ (e: 'changed'): void }>();

const { t, locale } = useI18n();
const service = new CrmService();

const entries = ref<ActivityRow[]>([]);
const loading = ref(false);
const saving = ref(false);
const error = ref<string | null>(null);

const on = computed(() => (props.dealId ? { deal_id: props.dealId } : { contact_id: props.contactId }));

const load = async () => {
  loading.value = true;
  error.value = null;
  try {
    entries.value = await service.listActivities(on.value);
  } catch (e) {
    error.value = crmErrorMessage(e);
  } finally {
    loading.value = false;
  }
};

onMounted(load);
watch(() => [props.contactId, props.dealId], load);

/* ── composer ─────────────────────────────────────────────────────────── */

const blank = (kind: ActivityKind = 'call') => ({
  kind,
  direction: (kind === 'note' ? null : 'out') as 'in' | 'out' | null,
  occurred_at: toLocalInput(),
  minutes: '' as string | number,
  subject: '',
  body: '',
  outcome: '',
});

const draft = ref(blank());
const editingId = ref<string | null>(null);

const kindIcon: Record<ActivityKind, string> = {
  call: 'mdi-phone',
  email: 'mdi-email-outline',
  meeting: 'mdi-account-group-outline',
  note: 'mdi-note-text-outline',
  message: 'mdi-message-text-outline',
};

const setKind = (kind: ActivityKind) => {
  draft.value.kind = kind;
  if (kind === 'note') draft.value.direction = null;
  else if (draft.value.direction === null) draft.value.direction = 'out';
};

const payload = (): ActivityDraft => ({
  kind: draft.value.kind,
  direction: draft.value.kind === 'note' ? null : draft.value.direction,
  occurred_at: draft.value.occurred_at ? new Date(draft.value.occurred_at).toISOString() : null,
  duration_seconds: draft.value.minutes === '' || draft.value.minutes === null ? null : Math.round(Number(draft.value.minutes) * 60),
  subject: draft.value.subject,
  body: draft.value.body,
  outcome: draft.value.outcome,
});

const canSubmit = computed(() => !!(draft.value.body?.trim() || draft.value.subject?.trim() || draft.value.outcome?.trim()));

const submit = async () => {
  if (!canSubmit.value) return;
  saving.value = true;
  error.value = null;
  try {
    if (editingId.value) await service.updateActivity(editingId.value, payload());
    else await service.logActivity(on.value, payload());
    draft.value = blank(draft.value.kind);
    editingId.value = null;
    await load();
    emit('changed');
  } catch (e) {
    error.value = crmErrorMessage(e);
  } finally {
    saving.value = false;
  }
};

const startEdit = (entry: ActivityRow) => {
  editingId.value = entry.id;
  draft.value = {
    kind: entry.kind,
    direction: entry.direction,
    occurred_at: entry.occurred_at ? toLocalInput(new Date(entry.occurred_at)) : toLocalInput(),
    minutes: entry.duration_seconds ? Math.round(entry.duration_seconds / 60) : '',
    subject: entry.subject ?? '',
    body: entry.body ?? '',
    outcome: entry.outcome ?? '',
  };
};

const cancelEdit = () => {
  editingId.value = null;
  draft.value = blank(draft.value.kind);
};

const removing = ref<ActivityRow | null>(null);
const remove = async () => {
  if (!removing.value) return;
  try {
    await service.deleteActivity(removing.value.id);
    removing.value = null;
    await load();
    emit('changed');
  } catch (e) {
    error.value = crmErrorMessage(e);
    removing.value = null;
  }
};

const durationText = (seconds: number | null) => (seconds ? t('crm.activities.minutes', { n: Math.max(1, Math.round(seconds / 60)) }) : '');

defineExpose({ load });
</script>

<template>
  <div data-testid="activity-timeline">
    <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mb-3" closable @click:close="error = null">{{ error }}</v-alert>

    <v-card v-if="props.canLog" variant="outlined" class="mb-4" data-testid="activity-composer">
      <v-card-text>
        <v-btn-toggle :model-value="draft.kind" mandatory density="compact" variant="outlined" divided class="mb-3" @update:model-value="setKind">
          <v-btn v-for="kind in LOGGABLE_KINDS" :key="kind" :value="kind" size="small" :data-testid="`activity-kind-${kind}`">
            <v-icon start size="16">{{ kindIcon[kind] }}</v-icon>{{ t(`crm.activities.kinds.${kind}`) }}
          </v-btn>
        </v-btn-toggle>

        <v-row dense>
          <v-col v-if="draft.kind !== 'note'" cols="12" sm="4">
            <v-select
              v-model="draft.direction"
              :items="[{ value: 'out', title: t('crm.activities.out') }, { value: 'in', title: t('crm.activities.in') }]"
              :label="t('crm.activities.direction')"
              variant="outlined"
              density="compact"
              hide-details
            />
          </v-col>
          <v-col cols="12" :sm="draft.kind === 'note' ? 8 : 5">
            <v-text-field v-model="draft.occurred_at" type="datetime-local" :label="t('crm.activities.when')" variant="outlined" density="compact" hide-details />
          </v-col>
          <v-col v-if="draft.kind === 'call' || draft.kind === 'meeting'" cols="12" sm="3">
            <v-text-field v-model="draft.minutes" type="number" min="0" :label="t('crm.activities.duration')" variant="outlined" density="compact" hide-details />
          </v-col>
          <v-col v-if="draft.kind === 'email' || draft.kind === 'meeting'" cols="12">
            <v-text-field v-model="draft.subject" :label="t('crm.activities.subject')" variant="outlined" density="compact" hide-details />
          </v-col>
          <v-col cols="12">
            <v-textarea v-model="draft.body" :label="t('crm.activities.body')" rows="2" auto-grow variant="outlined" density="compact" hide-details data-testid="activity-body" />
          </v-col>
          <v-col v-if="draft.kind !== 'note'" cols="12">
            <v-text-field v-model="draft.outcome" :label="t('crm.activities.outcome')" :placeholder="t('crm.activities.outcomeHint')" variant="outlined" density="compact" hide-details />
          </v-col>
        </v-row>

        <div class="d-flex justify-end mt-3 ga-2">
          <v-btn v-if="editingId" variant="text" size="small" @click="cancelEdit">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" size="small" :loading="saving" :disabled="!canSubmit" data-testid="activity-save" @click="submit">
            {{ editingId ? t('common.actions.save') : t('crm.activities.log') }}
          </v-btn>
        </div>
      </v-card-text>
    </v-card>

    <v-progress-linear v-if="loading" indeterminate class="mb-2" />

    <p v-if="!loading && !entries.length" class="text-body-2 text-medium-emphasis">{{ t('crm.activities.empty') }}</p>

    <v-timeline v-else side="end" density="compact" align="start" truncate-line="both">
      <v-timeline-item v-for="entry in entries" :key="entry.id" size="small" dot-color="grey-lighten-1" :icon="kindIcon[entry.kind]" data-testid="activity-entry">
        <div class="d-flex align-start">
          <div class="flex-grow-1">
            <div class="text-body-2">
              <strong>{{ t(`crm.activities.kinds.${entry.kind}`) }}</strong>
              <span v-if="entry.direction" class="text-medium-emphasis"> · {{ t(`crm.activities.${entry.direction}`) }}</span>
              <span v-if="entry.duration_seconds" class="text-medium-emphasis"> · {{ durationText(entry.duration_seconds) }}</span>
              <span v-if="entry.deal_title && !props.dealId" class="text-medium-emphasis"> · {{ entry.deal_title }}</span>
            </div>
            <div v-if="entry.subject" class="text-body-2 font-weight-medium">{{ entry.subject }}</div>
            <div v-if="entry.body" class="text-body-2" style="white-space: pre-line">{{ entry.body }}</div>
            <div v-if="entry.outcome" class="text-body-2"><v-icon size="14" class="mr-1">mdi-arrow-right</v-icon>{{ entry.outcome }}</div>
            <div class="text-caption text-medium-emphasis">
              {{ formatDateTime(entry.occurred_at, locale) }}
              <span v-if="entry.admin_name"> · {{ entry.admin_name }}</span>
              <span v-else-if="entry.kind === 'message'"> · {{ t('crm.activities.fromCustomer') }}</span>
            </div>
          </div>
          <div v-if="entry.can_edit" class="d-flex">
            <v-btn icon="mdi-pencil" size="x-small" variant="text" :title="t('common.actions.edit')" @click="startEdit(entry)" />
            <v-btn icon="mdi-delete-outline" size="x-small" variant="text" :title="t('common.actions.delete')" @click="removing = entry" />
          </div>
        </div>
      </v-timeline-item>
    </v-timeline>

    <v-dialog :model-value="!!removing" max-width="420" @update:model-value="removing = null">
      <v-card>
        <v-card-title>{{ t('crm.activities.deleteTitle') }}</v-card-title>
        <v-card-text>{{ t('crm.activities.deleteBody') }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="removing = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" @click="remove">{{ t('common.actions.delete') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
