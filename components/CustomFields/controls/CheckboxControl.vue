<script setup lang="ts">
import type { CustomFieldDescriptor } from '~/types/custom-fields';

const props = defineProps<{
  descriptor: CustomFieldDescriptor;
  modelValue: unknown;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', value: boolean | null): void }>();

/**
 * `indeterminate` when the value is null, and that is not decoration.
 *
 * The backend keeps three states on purpose: null means nobody has answered,
 * which is different from a deliberate no. A control that rendered null as an
 * empty box would turn every unfilled record into a negative the moment
 * somebody saved the form without touching it.
 */
const isNull = computed(() => props.modelValue === null || props.modelValue === undefined);
</script>

<template>
  <v-checkbox
    :model-value="isNull ? null : !!props.modelValue"
    :indeterminate="isNull"
    :label="props.descriptor.label"
    :hint="props.descriptor.help_text ?? undefined"
    :persistent-hint="!!props.descriptor.help_text"
    :disabled="!props.descriptor.editable"
    density="comfortable"
    @update:model-value="emit('update:modelValue', $event === null ? null : !!$event)"
  />
</template>
