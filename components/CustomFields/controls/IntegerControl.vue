<script setup lang="ts">
import type { CustomFieldDescriptor } from '~/types/custom-fields';

const props = defineProps<{
  descriptor: CustomFieldDescriptor;
  modelValue: unknown;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', value: number | null): void }>();

/**
 * Emits a NUMBER or null, never a string.
 *
 * `v-text-field` with `type="number"` still hands back a string, and sending
 * "12" where the column is INT works by coercion until the day somebody types
 * a space — so the conversion happens here, once, rather than being assumed
 * everywhere downstream.
 */
const onInput = (raw: string) => {
  const trimmed = raw.trim();

  if (trimmed === '') {
    emit('update:modelValue', null);
    return;
  }

  const parsed = Number(trimmed);

  // A partially typed "-" or "1e" is not a number yet. Emitting null for it
  // would wipe what the person is in the middle of writing, so it is ignored
  // until it parses.
  if (Number.isFinite(parsed)) emit('update:modelValue', Math.trunc(parsed));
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
    type="number"
    step="1"
    variant="outlined"
    density="comfortable"
    @update:model-value="onInput"
  />
</template>
