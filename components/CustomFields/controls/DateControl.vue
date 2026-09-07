<script setup lang="ts">
import type { CustomFieldDescriptor } from '~/types/custom-fields';

const props = defineProps<{
  descriptor: CustomFieldDescriptor;
  modelValue: unknown;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', value: string | null): void }>();

/**
 * A native date input, which stores and emits ISO (`Y-m-d`) regardless of how
 * the browser draws it — a Portuguese user sees 12/09/2026 and the value on
 * the wire is 2026-09-12.
 *
 * That is the whole reason not to hand-roll a masked text field here: the
 * display order is the browser's business and the stored order is the
 * database's, and letting one leak into the other is how a date field starts
 * saving the wrong day for half its users.
 */
</script>

<template>
  <v-text-field
    :model-value="(props.modelValue as string) ?? ''"
    :label="props.descriptor.label"
    :hint="props.descriptor.help_text ?? undefined"
    :persistent-hint="!!props.descriptor.help_text"
    :prepend-inner-icon="props.descriptor.icon ?? undefined"
    :readonly="!props.descriptor.editable"
    type="date"
    variant="outlined"
    density="comfortable"
    @update:model-value="emit('update:modelValue', $event === '' ? null : $event)"
  />
</template>
