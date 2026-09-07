<script setup lang="ts">
import type { CustomFieldDescriptor } from '~/types/custom-fields';

const props = defineProps<{
  descriptor: CustomFieldDescriptor;
  modelValue: unknown;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', value: string | null): void }>();

const { locale } = useI18n();

/**
 * The option's KEY travels; the label is only ever drawn.
 *
 * The stored value is a key rather than an index precisely so the tenant can
 * reorder or rename options without silently changing what existing rows say,
 * and binding the control to anything else would give that back.
 */
const items = computed(() =>
  (props.descriptor.items?.options ?? []).map(option => ({
    value: option.key,
    // The reader's language, then anything authored, then the bare key —
    // showing a label in the wrong language beats showing a handle.
    title: option.labels?.[locale.value] ?? Object.values(option.labels ?? {})[0] ?? option.key,
  })),
);
</script>

<template>
  <v-select
    :model-value="(props.modelValue as string) ?? null"
    :items="items"
    :label="props.descriptor.label"
    :hint="props.descriptor.help_text ?? undefined"
    :persistent-hint="!!props.descriptor.help_text"
    :prepend-inner-icon="props.descriptor.icon ?? undefined"
    :readonly="!props.descriptor.editable"
    clearable
    variant="outlined"
    density="comfortable"
    @update:model-value="emit('update:modelValue', $event ?? null)"
  />
</template>
