<script setup lang="ts">
import { MENU_ALLERGENS, MENU_LIMITS, MENU_TAGS, type MenuGroupDraft } from '~/types/menus';
import { emptyOption } from '~/utils/menus';

/**
 * One course of a menu in the editor: its name, whether guests choose
 * between the picked dishes or every picked dish is served to everyone, how
 * many the client picks, and its dishes. The course is edited in place.
 */
const props = defineProps<{
  course: MenuGroupDraft;
  index: number;
  count: number;
  disabled: boolean;
  /** Messages for this course's fields, keyed `name`, `choices`, `options.<j>.name`. */
  errors: Record<string, string>;
}>();

const emit = defineEmits<{ move: [by: -1 | 1]; remove: [] }>();

const { t } = useI18n();

/** Stable keys for dishes that have no id yet, so moving one keeps its inputs. */
const keys = new WeakMap<object, string>();
let next = 0;
const keyOf = (item: object) => {
  if (!keys.has(item)) keys.set(item, `dish-${next++}`);
  return keys.get(item)!;
};

const open = ref<Record<string, boolean>>({});

const addDish = () => props.course.options.push(emptyOption());

const moveDish = (j: number, by: -1 | 1) => {
  const k = j + by;
  if (k < 0 || k >= props.course.options.length) return;
  const list = props.course.options;
  [list[j], list[k]] = [list[k], list[j]];
};

const removeDish = (j: number) => props.course.options.splice(j, 1);

const toggle = (list: string[], value: string) => {
  const i = list.indexOf(value);
  if (i >= 0) list.splice(i, 1);
  else list.push(value);
};

const tid = (suffix: string) => `course-${props.index}-${suffix}`;
</script>

<template>
  <v-card elevation="0" border class="mb-3" :data-testid="tid('card')">
    <v-card-text>
      <div class="d-flex align-start ga-2">
        <v-text-field
          v-model="course.name"
          :label="t('menus.editor.courseName') + ' *'"
          :placeholder="t('menus.editor.courseNamePlaceholder')"
          :counter="MENU_LIMITS.groupName"
          :error-messages="errors.name"
          variant="outlined"
          density="compact"
          :disabled="disabled"
          :data-testid="tid('name')"
        />
        <template v-if="!disabled">
          <v-btn icon="mdi-arrow-up" size="small" variant="text" :disabled="index === 0" :title="t('menus.editor.moveUp')" @click="emit('move', -1)" />
          <v-btn icon="mdi-arrow-down" size="small" variant="text" :disabled="index === count - 1" :title="t('menus.editor.moveDown')" @click="emit('move', 1)" />
          <v-btn icon="mdi-delete-outline" size="small" variant="text" color="error" :title="t('menus.editor.removeCourse')" :data-testid="tid('remove')" @click="emit('remove')" />
        </template>
      </div>

      <v-btn-toggle
        :model-value="course.per_guest"
        mandatory
        density="compact"
        variant="outlined"
        divided
        color="primary"
        class="mb-1"
        :disabled="disabled"
        @update:model-value="(v: boolean) => (course.per_guest = v)"
      >
        <v-btn :value="false" size="small" :data-testid="tid('everyone')">{{ t('menus.fields.servedToEveryone') }}</v-btn>
        <v-btn :value="true" size="small" :data-testid="tid('per-guest')">{{ t('menus.fields.perGuest') }}</v-btn>
      </v-btn-toggle>
      <p class="text-caption text-medium-emphasis mb-3">{{ course.per_guest ? t('menus.fields.perGuestHint') : t('menus.fields.servedToEveryoneHint') }}</p>

      <div class="d-flex align-center flex-wrap ga-2">
        <span class="text-body-2">{{ t('menus.editor.clientPicks') }}</span>
        <v-text-field
          v-model.number="course.min_choices"
          :label="t('menus.editor.min')"
          type="number"
          min="0"
          variant="outlined"
          density="compact"
          hide-details
          style="max-width: 96px"
          :disabled="disabled"
          :data-testid="tid('min')"
        />
        <span class="text-body-2">–</span>
        <v-text-field
          v-model.number="course.max_choices"
          :label="t('menus.editor.max')"
          type="number"
          min="1"
          variant="outlined"
          density="compact"
          hide-details
          style="max-width: 96px"
          :disabled="disabled"
          :data-testid="tid('max')"
        />
      </div>
      <div v-if="errors.choices" class="text-caption text-error mt-1">{{ errors.choices }}</div>

      <div class="text-subtitle-2 mt-4 mb-2">{{ t('menus.editor.dishes') }}</div>
      <div v-for="(dish, j) in course.options" :key="dish.id ?? keyOf(dish)" class="menu-dish mb-2" :data-testid="tid(`dish-${j}`)">
        <div class="d-flex align-start ga-2">
          <v-text-field
            v-model="dish.name"
            :label="t('menus.editor.dishName') + ' *'"
            :counter="MENU_LIMITS.optionName"
            :error-messages="errors[`options.${j}.name`]"
            variant="outlined"
            density="compact"
            :disabled="disabled"
            :data-testid="tid(`dish-${j}-name`)"
          />
          <v-text-field
            :model-value="dish.extra_price ?? ''"
            :label="t('menus.fields.supplement')"
            :hint="t('menus.fields.supplementHint')"
            type="number"
            min="0"
            step="0.01"
            variant="outlined"
            density="compact"
            style="max-width: 150px"
            :disabled="disabled"
            :data-testid="tid(`dish-${j}-price`)"
            @update:model-value="(v: string) => (dish.extra_price = v === '' ? null : v)"
          />
          <template v-if="!disabled">
            <v-btn icon="mdi-arrow-up" size="x-small" variant="text" :disabled="j === 0" :title="t('menus.editor.moveUp')" @click="moveDish(j, -1)" />
            <v-btn icon="mdi-arrow-down" size="x-small" variant="text" :disabled="j === course.options.length - 1" :title="t('menus.editor.moveDown')" @click="moveDish(j, 1)" />
            <v-btn icon="mdi-close" size="x-small" variant="text" color="error" :title="t('menus.editor.removeDish')" :data-testid="tid(`dish-${j}-remove`)" @click="removeDish(j)" />
          </template>
        </div>
        <v-textarea
          :model-value="dish.description ?? ''"
          :label="t('common.labels.description')"
          :counter="MENU_LIMITS.optionDescription"
          rows="1"
          auto-grow
          variant="outlined"
          density="compact"
          :disabled="disabled"
          :data-testid="tid(`dish-${j}-description`)"
          @update:model-value="(v: string) => (dish.description = v)"
        />
        <div class="d-flex flex-wrap align-center ga-1">
          <span class="text-caption text-medium-emphasis mr-1">{{ t('menus.fields.dietTags') }}</span>
          <v-chip
            v-for="tag in MENU_TAGS"
            :key="tag"
            size="small"
            :variant="dish.tags.includes(tag) ? 'flat' : 'outlined'"
            :color="dish.tags.includes(tag) ? 'success' : undefined"
            :disabled="disabled"
            :data-testid="tid(`dish-${j}-tag-${tag}`)"
            @click="toggle(dish.tags, tag)"
          >{{ t(`menus.tags.${tag}`) }}</v-chip>
        </div>
        <div class="mt-1">
          <v-btn
            size="small"
            variant="text"
            class="px-1"
            :append-icon="open[keyOf(dish)] ? 'mdi-chevron-up' : 'mdi-chevron-down'"
            :data-testid="tid(`dish-${j}-allergens-toggle`)"
            @click="open[keyOf(dish)] = !open[keyOf(dish)]"
          >
            {{ t('menus.fields.allergens') }}<span v-if="dish.allergens.length">&nbsp;({{ dish.allergens.length }})</span>
          </v-btn>
          <span v-if="!open[keyOf(dish)] && dish.allergens.length" class="text-caption text-medium-emphasis">
            {{ dish.allergens.map(a => t(`menus.allergens.${a}`)).join(', ') }}
          </span>
          <div v-if="open[keyOf(dish)]" class="d-flex flex-wrap ga-1 mt-1">
            <v-chip
              v-for="allergen in MENU_ALLERGENS"
              :key="allergen"
              size="small"
              :variant="dish.allergens.includes(allergen) ? 'flat' : 'outlined'"
              :color="dish.allergens.includes(allergen) ? 'warning' : undefined"
              :disabled="disabled"
              :data-testid="tid(`dish-${j}-allergen-${allergen}`)"
              @click="toggle(dish.allergens, allergen)"
            >{{ t(`menus.allergens.${allergen}`) }}</v-chip>
          </div>
        </div>
      </div>
      <p v-if="!course.options.length" class="text-caption text-medium-emphasis">{{ t('menus.editor.noDishes') }}</p>
      <v-btn v-if="!disabled" size="small" variant="tonal" prepend-icon="mdi-plus" :data-testid="tid('dish-add')" @click="addDish">{{ t('menus.editor.addDish') }}</v-btn>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.menu-dish {
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}
</style>
