<script setup lang="ts">
import type { CustomFieldDescriptor } from '~/types/custom-fields';

const props = defineProps<{
  descriptor: CustomFieldDescriptor;
  modelValue: unknown;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', value: string | null): void }>();

/**
 * Emits a STRING, and that is deliberate.
 *
 * The column is DECIMAL(14,4) and the backend keeps it as a string precisely
 * so nothing rounds it. Parsing to a JavaScript number here would push it
 * through a float on the way out — the one place this whole type exists to
 * avoid — so the text is passed through and the server does the arithmetic.
 *
 * A comma is accepted and normalised, because a Portuguese admin types 12,50.
 */
const onInput = (raw: string) => {
  const trimmed = raw.trim().replace(',', '.');

  emit('update:modelValue', trimmed === '' ? null : trimmed);
};
</script>

<template>
  <v-text-field
    :model-value="props.modelValue ?? ''"
    :label="props.descriptor.label"
    :hint="props.descriptor.help_text ?? undefined"
    :persistent-hint="!!props.descriptor.help_text"
    :prepend-inner-icon="props.descriptor.icon ?? undefined"
    :readonly="!props.descriptor.editable"
    inputmode="decimal"
    variant="outlined"
    density="comfortable"
    @update:model-value="onInput"
  />
</template>
