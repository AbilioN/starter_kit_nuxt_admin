<script setup lang="ts">
import CustomFieldFormSection from '~/components/CustomFields/CustomFieldFormSection.vue';
import { PANEL_LANGUAGES } from '~/utils/languages';
import type { ContactDraft, ContactRow } from '~/types/crm';
import type { CustomFieldDescriptor, CustomFieldValue } from '~/types/custom-fields';

/**
 * Create or edit a contact: the core fields, who it is assigned to, the
 * person's consent, and the tenant's own fields.
 */
const props = defineProps<{
  modelValue: boolean;
  /** The contact being edited; null to create one. */
  contact: ContactRow | null;
  assignees: { id: string; name: string }[];
  descriptors: CustomFieldDescriptor[];
  values: CustomFieldValue[];
  saving?: boolean;
  error?: string | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', open: boolean): void;
  (e: 'save', draft: ContactDraft): void;
}>();

const { t } = useI18n();

const name = ref('');
const email = ref('');
const phone = ref('');
const organization = ref('');
const locale = ref<string | null>(null);
const assigned = ref<string | null>(null);
const consent = ref(false);
const customDraft = ref<Record<string, unknown>>({});

// Re-adopted on open, never while typing: the form owns its draft.
watch(() => props.modelValue, (open) => {
  if (!open) return;
  const c = props.contact;
  name.value = c?.name ?? '';
  email.value = c?.email ?? '';
  phone.value = c?.phone ?? '';
  organization.value = c?.organization ?? '';
  locale.value = c?.locale ?? null;
  assigned.value = c?.assigned_admin_id ?? null;
  consent.value = !!c?.consent_given_at;
  customDraft.value = {};
}, { immediate: true });

const assigneeItems = computed(() => [
  { value: null, title: t('crm.common.nobody') },
  ...props.assignees.map(a => ({ value: a.id, title: a.name })),
]);

const languageItems = computed(() => [
  { value: null, title: t('crm.common.notSet') },
  ...PANEL_LANGUAGES.map(l => ({ value: l.code, title: l.label })),
]);

const submit = () => {
  if (!name.value.trim()) return;

  const draft: ContactDraft = {
    name: name.value.trim(),
    email: email.value,
    phone: phone.value,
    organization: organization.value,
    locale: locale.value,
    assigned_admin_id: assigned.value,
    custom: customDraft.value,
  };

  // Recorded once, when it is first given; unticking does not erase when it was.
  if (consent.value && !props.contact?.consent_given_at) {
    draft.consent_given_at = new Date().toISOString();
    draft.consent_source = 'panel';
  } else if (!consent.value && props.contact?.consent_given_at) {
    draft.consent_given_at = null;
    draft.consent_source = null;
  }

  emit('save', draft);
};
</script>

<template>
  <v-dialog :model-value="props.modelValue" max-width="640" @update:model-value="emit('update:modelValue', $event)">
    <v-card data-testid="contact-form">
      <v-card-title>{{ props.contact ? t('crm.contacts.edit') : t('crm.contacts.new') }}</v-card-title>
      <v-card-text>
        <v-alert v-if="props.error" type="error" variant="tonal" density="compact" class="mb-4">{{ props.error }}</v-alert>

        <v-row dense>
          <v-col cols="12">
            <v-text-field v-model="name" :label="t('crm.contacts.fields.name') + ' *'" variant="outlined" density="compact" autofocus data-testid="contact-name" />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field v-model="email" :label="t('crm.contacts.fields.email')" type="email" variant="outlined" density="compact" data-testid="contact-email" />
          </v-col>
          <v-col cols="12" md="6">
            <v-text-field v-model="phone" :label="t('crm.contacts.fields.phone')" variant="outlined" density="compact" data-testid="contact-phone" />
          </v-col>
          <v-col cols="12">
            <v-text-field v-model="organization" :label="t('crm.contacts.fields.organization')" variant="outlined" density="compact" />
          </v-col>
          <v-col cols="12" md="6">
            <v-select v-model="assigned" :items="assigneeItems" :label="t('crm.common.assignedTo')" variant="outlined" density="compact" />
          </v-col>
          <v-col cols="12" md="6">
            <v-select v-model="locale" :items="languageItems" :label="t('crm.contacts.fields.locale')" variant="outlined" density="compact" />
          </v-col>
          <v-col cols="12">
            <v-checkbox v-model="consent" :label="t('crm.contacts.consent')" density="compact" hide-details />
            <p class="text-caption text-medium-emphasis ml-10">{{ t('crm.contacts.consentHint') }}</p>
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
        <v-btn color="primary" variant="flat" :loading="props.saving" :disabled="!name.trim()" data-testid="contact-save" @click="submit">
          {{ t('common.actions.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
