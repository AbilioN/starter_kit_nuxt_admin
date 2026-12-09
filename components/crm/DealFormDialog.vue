<script setup lang="ts">
import CustomFieldFormSection from '~/components/CustomFields/CustomFieldFormSection.vue';
import { CrmService } from '~/services/CrmService';
import type { DealDraft, DealRow, Pipeline } from '~/types/crm';
import type { CustomFieldDescriptor, CustomFieldValue } from '~/types/custom-fields';

/**
 * Create or edit a deal. Creating one picks its contact (searched on the
 * server, among the contacts this person may read) and where it starts; a
 * stage change on an existing deal goes through the same route as a drag on
 * the board.
 */
const props = defineProps<{
  modelValue: boolean;
  deal: DealRow | null;
  /** Fixed contact, when opened from a contact's page. */
  contact?: { id: string; name: string } | null;
  pipelines: Pipeline[];
  defaultPipelineId: string | null;
  assignees: { id: string; name: string }[];
  currency: string;
  descriptors: CustomFieldDescriptor[];
  values: CustomFieldValue[];
  saving?: boolean;
  error?: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', open: boolean): void;
  (e: 'save', draft: DealDraft): void;
}>();

const { t } = useI18n();
const service = new CrmService();

const title = ref('');
const contactId = ref<string | null>(null);
const pipelineId = ref<string | null>(null);
const stageId = ref<string | null>(null);
const value = ref<string>('');
const currency = ref('');
const assigned = ref<string | null>(null);
const customDraft = ref<Record<string, unknown>>({});

const contactItems = ref<{ value: string; title: string }[]>([]);
const contactSearch = ref('');
const searching = ref(false);

watch(() => props.modelValue, (open) => {
  if (!open) return;
  const d = props.deal;
  title.value = d?.title ?? '';
  const fixed = props.contact ?? (d?.contact && !Array.isArray(d.contact) ? d.contact : null);
  contactId.value = fixed?.id ?? null;
  contactItems.value = fixed ? [{ value: fixed.id, title: fixed.name }] : [];
  pipelineId.value = d?.pipeline_id ?? props.defaultPipelineId;
  stageId.value = d?.stage_id ?? null;
  value.value = d?.value ?? '';
  currency.value = d?.currency ?? '';
  assigned.value = d?.assigned_admin_id ?? null;
  customDraft.value = {};
}, { immediate: true });

let timer: ReturnType<typeof setTimeout> | null = null;
watch(contactSearch, (term) => {
  if (props.contact || props.deal) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    const q = (term ?? '').trim();
    if (q.length < 2) return;
    searching.value = true;
    try {
      const rows = await service.searchContacts(q);
      contactItems.value = rows.map(r => ({ value: r.id, title: [r.name, r.organization].filter(Boolean).join(' · ') }));
    } finally {
      searching.value = false;
    }
  }, 300);
});

const pipelineItems = computed(() => props.pipelines.filter(p => p.is_active).map(p => ({ value: p.id, title: p.name })));

const stageItems = computed(() => props.pipelines.find(p => p.id === pipelineId.value)?.stages
  .filter(s => s.is_active)
  .map(s => ({ value: s.id, title: s.name })) ?? []);

// A stage belongs to one pipeline: changing the pipeline clears a stage
// that is no longer in it.
watch(pipelineId, () => {
  if (stageId.value && !stageItems.value.some(s => s.value === stageId.value)) stageId.value = null;
});

const assigneeItems = computed(() => [
  { value: null, title: t('crm.common.nobody') },
  ...props.assignees.map(a => ({ value: a.id, title: a.name })),
]);

const canSave = computed(() => !!title.value.trim() && !!contactId.value);

const submit = () => {
  if (!canSave.value) return;

  const draft: DealDraft = {
    title: title.value.trim(),
    value: value.value === '' ? null : value.value,
    currency: currency.value || null,
    assigned_admin_id: assigned.value,
    custom: customDraft.value,
  };

  if (!props.deal) {
    draft.contact_id = contactId.value!;
    draft.pipeline_id = pipelineId.value;
    draft.stage_id = stageId.value;
  } else if (stageId.value && stageId.value !== props.deal.stage_id) {
    draft.stage_id = stageId.value;
  }

  emit('save', draft);
};
</script>

<template>
  <v-dialog :model-value="props.modelValue" max-width="640" @update:model-value="emit('update:modelValue', $event)">
    <v-card data-testid="deal-form">
      <v-card-title>{{ props.deal ? t('crm.deals.edit') : t('crm.deals.new') }}</v-card-title>
      <v-card-text>
        <v-alert v-if="props.error" type="error" variant="tonal" density="compact" class="mb-4">{{ props.error }}</v-alert>

        <v-row dense>
          <v-col cols="12">
            <v-autocomplete
              v-model="contactId"
              v-model:search="contactSearch"
              :items="contactItems"
              :loading="searching"
              :disabled="!!props.contact || !!props.deal"
              :label="t('crm.deals.fields.contact') + ' *'"
              :no-data-text="t('crm.deals.searchContact')"
              variant="outlined"
              density="compact"
              no-filter
              data-testid="deal-contact"
            />
          </v-col>
          <v-col cols="12">
            <v-text-field v-model="title" :label="t('crm.deals.fields.title') + ' *'" variant="outlined" density="compact" data-testid="deal-title" />
          </v-col>
          <v-col cols="12" md="6">
            <v-select v-model="pipelineId" :items="pipelineItems" :disabled="!!props.deal" :label="t('crm.deals.fields.pipeline')" variant="outlined" density="compact" />
          </v-col>
          <v-col cols="12" md="6">
            <v-select
              v-model="stageId"
              :items="stageItems"
              :label="t('crm.deals.fields.stage')"
              :placeholder="t('crm.deals.firstStage')"
              persistent-placeholder
              clearable
              variant="outlined"
              density="compact"
            />
          </v-col>
          <v-col cols="8" md="6">
            <v-text-field v-model="value" :label="t('crm.deals.fields.value')" type="number" min="0" step="0.01" variant="outlined" density="compact" data-testid="deal-value" />
          </v-col>
          <v-col cols="4" md="2">
            <v-text-field v-model="currency" :label="t('crm.deals.fields.currency')" :placeholder="props.currency" persistent-placeholder maxlength="3" variant="outlined" density="compact" />
          </v-col>
          <v-col cols="12" md="4">
            <v-select v-model="assigned" :items="assigneeItems" :label="t('crm.common.assignedTo')" variant="outlined" density="compact" />
          </v-col>
        </v-row>

        <CustomFieldFormSection
          v-if="props.descriptors.length"
          class="mt-4"
          :descriptors="props.descriptors"
          :values="props.values"
          @update:draft="customDraft = $event"
        />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)">{{ t('common.actions.cancel') }}</v-btn>
        <v-btn color="primary" variant="flat" :loading="props.saving" :disabled="!canSave" data-testid="deal-save" @click="submit">
          {{ t('common.actions.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
