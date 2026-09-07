<script setup lang="ts">
import TextControl from './controls/TextControl.vue';
import TextareaControl from './controls/TextareaControl.vue';
import IntegerControl from './controls/IntegerControl.vue';
import DecimalControl from './controls/DecimalControl.vue';
import DateControl from './controls/DateControl.vue';
import CheckboxControl from './controls/CheckboxControl.vue';
import SelectControl from './controls/SelectControl.vue';
import type { CustomFieldDescriptor, CustomFieldType } from '~/types/custom-fields';

const props = defineProps<{
  descriptor: CustomFieldDescriptor;
  modelValue: unknown;
}>();

const emit = defineEmits<{ (e: 'update:modelValue', value: unknown): void }>();

/**
 * Type -> control, from STATIC imports.
 *
 * Not a runtime string name: `<component is="TextControl">` would need the
 * component registered globally, and a name that does not resolve renders
 * nothing at all — silently, with no console error and no build failure. This
 * panel's only CI gate is `nuxt build`, which cannot see an empty box.
 *
 * The map is `Partial` on purpose, so the fallback arm below is reachable and
 * TypeScript knows it.
 */
const CONTROLS: Partial<Record<CustomFieldType, unknown>> = {
  text: TextControl,
  textarea: TextareaControl,
  integer: IntegerControl,
  decimal: DecimalControl,
  date: DateControl,
  checkbox: CheckboxControl,
  select: SelectControl,
};

const control = computed(() => CONTROLS[props.descriptor.type]);

/**
 * Requiredness is marked in ONE place, not in seven controls.
 *
 * The server enforces it — a blank required field is a 422 that lands on this
 * input — but nothing on the screen said the field was mandatory, so the first
 * a person heard of it was the refusal. `required` is per reader (it can come
 * from a role rule), which is why it arrives on the descriptor rather than
 * being a property of the field.
 */
const descriptor = computed(() => (props.descriptor.required
  ? { ...props.descriptor, label: `${props.descriptor.label} *` }
  : props.descriptor));
</script>

<template>
  <component
    :is="control"
    v-if="control"
    :descriptor="descriptor"
    :model-value="props.modelValue"
    @update:model-value="emit('update:modelValue', $event)"
  />

  <!--
    The exhaustive default arm, and it is VISIBLE.

    A type registered on the backend before this panel learned to draw it must
    say so on the screen. The alternative — rendering nothing — looks exactly
    like a field that was never created, and the person who defined it would
    reasonably conclude the save failed.
  -->
  <v-alert v-else type="warning" variant="tonal" density="compact" class="mb-2">
    {{ $t('pages.customFields.unsupportedType', { type: props.descriptor.type }) }}
  </v-alert>
</template>
