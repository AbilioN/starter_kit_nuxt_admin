<script setup lang="ts">
import type { CustomFieldDescriptor, CustomFieldType } from '~/types/custom-fields';
import type { CustomFieldFilter } from '~/types/agenda';

/**
 * The filter half of a tenant-defined field.
 *
 * `is_filterable` is the most consequential thing a tenant decides about a
 * field. It is permanent — changing it rebuilds the table — and it spends one
 * of the host's 48 secondary index slots. The configuration screen says all of
 * that out loud, and until this component existed the flag bought nothing at
 * all: no screen filtered, and no endpoint took a parameter.
 *
 * ## It draws only what the server will accept
 *
 * The descriptors arrive already narrowed to what THIS reader may see, so a
 * field hidden from them is not in the list and cannot be typed into. That is
 * belt and braces rather than the enforcement — the server refuses a filter on
 * a field it did not describe, with the same 422 an invented key gets, because
 * a filter that narrows results reads a hidden value without ever returning
 * it. But an input that cannot succeed should not be drawn either.
 *
 * ## Ranges where a range is the question
 *
 * "Signed between March and June" and "worth over 5,000" are what a tenant
 * actually asks. Equality on a date or a decimal is nearly always the wrong
 * tool, so those three types get two boxes.
 */
const props = defineProps<{
  descriptors: CustomFieldDescriptor[];
  modelValue: Record<string, CustomFieldFilter>;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: Record<string, CustomFieldFilter>): void;
}>();

const { t } = useI18n();

/** Types the server accepts a `from`/`to` pair for. */
const RANGED: CustomFieldType[] = ['date', 'integer', 'decimal'];

/**
 * Only what the server will actually filter on.
 *
 * `filterable` rides on the descriptor and is the SERVER's answer, carrying
 * both halves it checks: the tenant asked for an index, and the type can carry
 * one. Re-deriving it here from `type` alone would disagree the first time a
 * tenant left the switch off on a filterable type — and `textarea` is
 * `MEDIUMTEXT`, which MySQL refuses to index at all, so it never appears.
 */
const filterable = computed(() => props.descriptors
  .filter(d => d.filterable === true)
  .sort((a, b) => (a.position - b.position) || (a.field - b.field)));

const isRanged = (d: CustomFieldDescriptor) => RANGED.includes(d.type);

const read = (column: string): CustomFieldFilter => props.modelValue[column] ?? null;

const readBound = (column: string, bound: 'from' | 'to'): string => {
  const current = props.modelValue[column];

  return typeof current === 'object' && current !== null ? String(current[bound] ?? '') : '';
};

/**
 * A cleared box REMOVES the key rather than sending an empty one.
 *
 * The draft is rebuilt each time rather than mutated in place: the parent owns
 * this state and a child that writes into a prop object is how this panel
 * froze once with "Maximum recursive updates exceeded".
 */
const write = (column: string, value: CustomFieldFilter) => {
  const next = { ...props.modelValue };
  const empty = value === null || value === '' ||
    (typeof value === 'object' && !value.from && !value.to);

  if (empty) delete next[column];
  else next[column] = value;

  emit('update:modelValue', next);
};

const writeBound = (column: string, bound: 'from' | 'to', value: string) => {
  const current = props.modelValue[column];
  const base = typeof current === 'object' && current !== null ? current : {};

  write(column, { ...base, [bound]: value || null });
};

const activeCount = computed(() => Object.keys(props.modelValue).length);

const clearAll = () => emit('update:modelValue', {});

/** Choices for a `select`, in the reader's language, falling back to the key. */
const { locale } = useI18n();

const optionsFor = (d: CustomFieldDescriptor) =>
  (d.items?.options ?? []).map(option => ({
    value: option.key,
    title: option.labels?.[locale.value] ?? Object.values(option.labels ?? {})[0] ?? option.key,
  }));
</script>

<template>
  <div v-if="filterable.length" class="d-flex align-center flex-wrap ga-2">
    <template v-for="d in filterable" :key="d.field">
      <!-- A range: two boxes, because "between" is the question. -->
      <template v-if="isRanged(d)">
        <v-text-field
          :model-value="readBound(d.key, 'from')"
          :label="t('pages.customFields.filterFrom', { field: d.label })"
          :type="d.type === 'date' ? 'date' : 'number'"
          :prepend-inner-icon="d.icon ?? undefined"
          variant="outlined"
          density="compact"
          hide-details
          clearable
          style="max-width: 190px"
          @update:model-value="writeBound(d.key, 'from', $event ?? '')"
        />
        <v-text-field
          :model-value="readBound(d.key, 'to')"
          :label="t('pages.customFields.filterTo', { field: d.label })"
          :type="d.type === 'date' ? 'date' : 'number'"
          variant="outlined"
          density="compact"
          hide-details
          clearable
          style="max-width: 190px"
          @update:model-value="writeBound(d.key, 'to', $event ?? '')"
        />
      </template>

      <v-select
        v-else-if="d.type === 'select'"
        :model-value="(read(d.key) as string) ?? null"
        :items="optionsFor(d)"
        :label="d.label"
        :prepend-inner-icon="d.icon ?? undefined"
        variant="outlined"
        density="compact"
        hide-details
        clearable
        style="max-width: 200px"
        @update:model-value="write(d.key, $event ?? null)"
      />

      <v-select
        v-else-if="d.type === 'checkbox'"
        :model-value="(read(d.key) as string) ?? null"
        :items="[
          { value: '1', title: t('pages.customFields.yes') },
          { value: '0', title: t('pages.customFields.no') },
        ]"
        :label="d.label"
        variant="outlined"
        density="compact"
        hide-details
        clearable
        style="max-width: 170px"
        @update:model-value="write(d.key, $event ?? null)"
      />

      <!--
        Text matches by PREFIX, and the hint says so. `LIKE 'x%'` uses the
        index the tenant paid for; `LIKE '%x%'` does not, so a contains search
        would quietly scan the table — worse than not offering one.
      -->
      <v-text-field
        v-else
        :model-value="(read(d.key) as string) ?? ''"
        :label="d.label"
        :placeholder="t('pages.customFields.filterStartsWith')"
        :prepend-inner-icon="d.icon ?? undefined"
        variant="outlined"
        density="compact"
        hide-details
        clearable
        style="max-width: 220px"
        @update:model-value="write(d.key, $event ?? null)"
      />
    </template>

    <v-btn
      v-if="activeCount > 0"
      variant="text"
      size="small"
      prepend-icon="mdi-filter-remove"
      @click="clearAll"
    >
      {{ t('pages.customFields.clearFilters', { count: activeCount }) }}
    </v-btn>
  </div>
</template>
