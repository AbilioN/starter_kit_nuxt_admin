<script setup lang="ts">
/**
 * A column heading that orders the list on the SERVER (CRM roadmap 2.3).
 *
 * The first click on a column sorts it ascending, the next one flips it. The
 * arrow is drawn only on the column actually in use, so the heading never
 * claims an order the rows are not in.
 */
const props = defineProps<{
  label: string;
  column: string;
  sort?: string;
  direction?: 'asc' | 'desc';
}>();

const emit = defineEmits<{
  (e: 'sort', payload: { sort: string; direction: 'asc' | 'desc' }): void;
}>();

const active = computed(() => props.sort === props.column);

const toggle = () => emit('sort', {
  sort: props.column,
  direction: active.value && props.direction === 'asc' ? 'desc' : 'asc',
});
</script>

<template>
  <button type="button" class="sortable-header" :class="{ 'sortable-header--active': active }" @click="toggle">
    <span>{{ props.label }}</span>
    <v-icon
      size="14"
      :icon="active ? (props.direction === 'asc' ? 'mdi-arrow-up' : 'mdi-arrow-down') : 'mdi-swap-vertical'"
      :class="active ? '' : 'text-disabled'"
    />
  </button>
</template>

<style scoped>
.sortable-header {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font: inherit;
  color: inherit;
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
}
.sortable-header--active { font-weight: 700; }
</style>
