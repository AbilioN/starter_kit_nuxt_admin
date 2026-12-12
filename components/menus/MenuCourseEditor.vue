<script setup lang="ts">
import { MENU_ALLERGENS, MENU_LIMITS, MENU_TAGS, type MenuGroupDraft, type MenuOptionDraft, type MenuPhoto, type Translations } from '~/types/menus';
import { emptyOption, textIn } from '~/utils/menus';

/**
 * One course of a menu in the editor: its name, whether guests choose
 * between the picked dishes or every picked dish is served to everyone, how
 * many the client picks, and its dishes, each with up to six photos. The
 * course is edited in place, its texts in the language the editor's tab
 * shows (docs/31 §2).
 */
const props = defineProps<{
  course: MenuGroupDraft;
  index: number;
  count: number;
  disabled: boolean;
  /** The language whose texts are shown and typed. */
  language: string;
  /** Messages for this course's fields, keyed `name`, `choices`, `options.<j>.name`, `options.<j>.description`. */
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

/* ── texts, in the tab's language ──────────────────────────────────── */

const textOf = (map: Translations) => map[props.language] ?? '';
const setText = (map: Translations, value: string | null) => {
  map[props.language] = value ?? '';
};
/** What another language says, as a placeholder while this one is empty. */
const elsewhere = (map: Translations): string => {
  if ((map[props.language] ?? '').trim()) return '';
  return textIn(Object.fromEntries(Object.entries(map).filter(([language]) => language !== props.language)));
};

/* ── photos: once the dish is saved (docs/31 §3) ─────────────────────── */

const photos = useDishPhotos();
const inputs: Record<string, HTMLInputElement | null> = {};
const pickPhoto = (dish: MenuOptionDraft) => { if (dish.id) inputs[dish.id]?.click(); };

const onPhoto = async (dish: MenuOptionDraft, e: Event) => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  input.value = '';
  if (!file) return;
  await photos.upload(dish, file, {
    type: t('menus.editor.photoType'),
    size: t('menus.editor.photoSize', { mb: MENU_LIMITS.photoMb }),
    full: t('menus.editor.dishPhotosFull', { n: MENU_LIMITS.dishPhotos }),
  });
};

const dragging = ref<{ dish: MenuOptionDraft; from: number } | null>(null);

const dropPhoto = (dish: MenuOptionDraft, to: number) => {
  const drag = dragging.value;
  dragging.value = null;
  if (!drag || drag.dish !== dish || drag.from === to) return;
  const ids = (dish.photos ?? []).map(p => p.id);
  const [moved] = ids.splice(drag.from, 1);
  ids.splice(to, 0, moved);
  photos.reorder(dish, ids);
};

const removePhoto = (dish: MenuOptionDraft, photo: MenuPhoto) => photos.remove(dish, photo);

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
          :model-value="textOf(course.names)"
          :label="t('menus.editor.courseName') + ' *'"
          :placeholder="elsewhere(course.names) || t('menus.editor.courseNamePlaceholder')"
          :counter="MENU_LIMITS.groupName"
          :error-messages="errors.name"
          variant="outlined"
          density="compact"
          :disabled="disabled"
          :data-testid="tid('name')"
          @update:model-value="(v: string) => setText(course.names, v)"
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
            :model-value="textOf(dish.names)"
            :label="t('menus.editor.dishName') + ' *'"
            :placeholder="elsewhere(dish.names)"
            :counter="MENU_LIMITS.optionName"
            :error-messages="errors[`options.${j}.name`]"
            variant="outlined"
            density="compact"
            :disabled="disabled"
            :data-testid="tid(`dish-${j}-name`)"
            @update:model-value="(v: string) => setText(dish.names, v)"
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
          :model-value="textOf(dish.descriptions)"
          :label="t('common.labels.description')"
          :placeholder="elsewhere(dish.descriptions)"
          :counter="MENU_LIMITS.optionDescription"
          :error-messages="errors[`options.${j}.description`]"
          rows="1"
          auto-grow
          variant="outlined"
          density="compact"
          :disabled="disabled"
          :data-testid="tid(`dish-${j}-description`)"
          @update:model-value="(v: string) => setText(dish.descriptions, v)"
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

        <!-- Photos (docs/31 §3): up to six, once the dish is saved; drag to order. -->
        <div class="mt-2" :data-testid="tid(`dish-${j}-photos`)">
          <span class="text-caption text-medium-emphasis">{{ t('menus.fields.photos') }}</span>
          <p v-if="!dish.id" class="text-caption text-medium-emphasis mb-0">{{ t('menus.editor.photosAfterSave') }}</p>
          <div v-else class="d-flex flex-wrap align-center ga-2 mt-1">
            <div
              v-for="(photo, k) in dish.photos ?? []"
              :key="photo.id"
              class="dish-photo"
              :class="{ 'dish-photo--dragging': dragging?.dish === dish && dragging?.from === k }"
              :draggable="!disabled"
              :data-testid="tid(`dish-${j}-photo-${k}`)"
              :data-photo-id="photo.id"
              @dragstart="dragging = { dish, from: k }"
              @dragend="dragging = null"
              @dragover.prevent
              @drop.prevent="dropPhoto(dish, k)"
            >
              <v-img :src="photo.url" width="72" height="72" cover class="rounded" />
              <v-btn
                v-if="!disabled"
                icon="mdi-close"
                size="x-small"
                density="comfortable"
                variant="flat"
                class="dish-photo__remove"
                :title="t('menus.editor.removePhoto')"
                :data-testid="tid(`dish-${j}-photo-${k}-remove`)"
                @click="removePhoto(dish, photo)"
              />
            </div>
            <template v-if="!disabled && (dish.photos?.length ?? 0) < MENU_LIMITS.dishPhotos">
              <input
                :ref="(el) => (inputs[dish.id!] = el as HTMLInputElement | null)"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                :data-testid="tid(`dish-${j}-photo-input`)"
                @change="(e: Event) => onPhoto(dish, e)"
              >
              <v-btn
                size="small"
                variant="tonal"
                prepend-icon="mdi-image-plus"
                :loading="!!photos.busy.value[dish.id]"
                :data-testid="tid(`dish-${j}-photo-add`)"
                @click="pickPhoto(dish)"
              >{{ t('menus.editor.addPhoto') }}</v-btn>
            </template>
            <span v-if="(dish.photos?.length ?? 0) > 1 && !disabled" class="text-caption text-medium-emphasis">{{ t('menus.editor.dragPhotos') }}</span>
          </div>
          <div v-if="dish.id && photos.errors.value[dish.id]" class="text-caption text-error mt-1">{{ photos.errors.value[dish.id] }}</div>
        </div>
      </div>
      <p v-if="!course.options.length" class="text-caption text-medium-emphasis">{{ t('menus.editor.noDishes') }}</p>
      <v-btn v-if="!disabled" size="small" variant="tonal" prepend-icon="mdi-plus" :data-testid="tid('dish-add')" @click="addDish">{{ t('menus.editor.addDish') }}</v-btn>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.dish-photo {
  position: relative;
  cursor: grab;
}
.dish-photo--dragging {
  opacity: 0.4;
}
.dish-photo__remove {
  position: absolute;
  top: -6px;
  right: -6px;
}
.menu-dish {
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.03);
}
</style>
