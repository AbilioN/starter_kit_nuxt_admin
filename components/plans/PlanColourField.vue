<script setup lang="ts">
/**
 * A colour for a plan element: a row of swatches that read well on a floor
 * plan, the browser's picker, and the hex itself for an exact brand colour.
 * Emits only valid `#RRGGBB` values.
 */
const props = defineProps<{
  modelValue: string | null | undefined;
  label: string;
  disabled?: boolean;
  testid?: string;
}>();

const emit = defineEmits<{ 'update:modelValue': [value: string] }>();

const SWATCHES = [
  '#FFFFFF', '#E2E8F0', '#94A3B8', '#475569', '#1F2937',
  '#FDE68A', '#FDBA74', '#FCA5A5', '#F9A8D4', '#C4B5FD',
  '#93C5FD', '#86EFAC', '#A7F3D0', '#D6B98C', '#8B5E3C',
];

const HEX = /^#[0-9A-Fa-f]{6}$/;

const current = computed(() => (props.modelValue && HEX.test(props.modelValue.slice(0, 7)) ? props.modelValue.slice(0, 7).toUpperCase() : null));
const text = ref(current.value ?? '');
watch(current, (value) => { text.value = value ?? ''; });

const pick = (value: string) => {
  if (props.disabled || !HEX.test(value)) return;
  emit('update:modelValue', value.toUpperCase());
};

const typed = () => {
  const value = text.value.trim();
  const hex = value.startsWith('#') ? value : `#${value}`;
  if (HEX.test(hex)) pick(hex);
  else text.value = current.value ?? '';
};
</script>

<template>
  <div class="plan-colour mb-2" :data-testid="testid">
    <div class="text-caption text-medium-emphasis mb-1">{{ label }}</div>
    <div class="d-flex flex-wrap ga-1 mb-1">
      <button
        v-for="swatch in SWATCHES"
        :key="swatch"
        type="button"
        class="plan-colour__swatch"
        :class="{ 'plan-colour__swatch--active': current === swatch }"
        :style="{ background: swatch }"
        :title="swatch"
        :disabled="disabled"
        :data-testid="testid ? `${testid}-${swatch.slice(1)}` : undefined"
        @click="pick(swatch)"
      />
    </div>
    <div class="d-flex align-center ga-2">
      <input
        type="color"
        class="plan-colour__picker"
        :value="current ?? '#FFFFFF'"
        :disabled="disabled"
        :aria-label="label"
        @change="(e: Event) => pick((e.target as HTMLInputElement).value)"
      >
      <v-text-field
        v-model="text"
        placeholder="#RRGGBB"
        variant="outlined"
        density="compact"
        hide-details
        maxlength="7"
        :disabled="disabled"
        :data-testid="testid ? `${testid}-hex` : undefined"
        @change="typed"
        @keydown.enter="typed"
      />
    </div>
  </div>
</template>

<style scoped>
.plan-colour__swatch {
  width: 20px;
  height: 20px;
  border-radius: 4px;
  border: 1px solid rgba(15, 23, 42, 0.25);
  cursor: pointer;
}
.plan-colour__swatch:disabled {
  cursor: default;
  opacity: 0.6;
}
.plan-colour__swatch--active {
  outline: 2px solid #2563EB;
  outline-offset: 1px;
}
.plan-colour__picker {
  width: 36px;
  height: 32px;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, 0.25);
  border-radius: 4px;
  background: none;
  cursor: pointer;
}
</style>
