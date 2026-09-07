<script setup lang="ts">
import type { CustomFieldDescriptor } from '~/types/custom-fields';

const props = defineProps<{
  descriptor: CustomFieldDescriptor;
  modelValue: unknown;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', value: string | null): void }>();

/**
 * No counter and no maxlength, unlike TextControl.
 *
 * A textarea is stored as MEDIUMTEXT — 16 MB — so there is no limit a person
 * could reach by typing, and showing "0 / 190" on a notes field would invent a
 * constraint that does not exist.
 */
</script>

<template>
  <v-textarea
    :model-value="(props.modelValue as string) ?? ''"
    :label="props.descriptor.label"
    :hint="props.descriptor.help_text ?? undefined"
    :persistent-hint="!!props.descriptor.help_text"
    :readonly="!props.descriptor.editable"
    rows="4"
    auto-grow
    variant="outlined"
    density="comfortable"
    @update:model-value="emit('update:modelValue', $event === '' ? null : $event)"
  />
</template>
