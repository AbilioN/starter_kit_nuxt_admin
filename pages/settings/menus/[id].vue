<script setup lang="ts">
import MenuCourseEditor from '~/components/menus/MenuCourseEditor.vue';
import { MENU_LIMITS, type MenuDraft } from '~/types/menus';
import { draftOf, draftProblems, emptyGroup, emptyMenu } from '~/utils/menus';

/**
 * One menu (root docs/30 §5.1): its name, description, photo, price per
 * person, whether it is a children's menu, and its courses and dishes.
 * `new` as the id starts an empty one. Saving sends the whole menu: a course
 * or dish removed here is retired on the server, never deleted, so an event
 * that chose it still reads.
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const notification = useNotification();
const { hasPermission } = usePermissions();
const editor = useMenuEditor();
const { menu, loading, saving, error, fieldErrors, notFound } = editor;

const id = computed(() => String(route.params.id));
const isNew = computed(() => id.value === 'new');
const canManage = computed(() => hasPermission('menu-manage'));

const draft = reactive<MenuDraft>(emptyMenu());

const reset = (next: MenuDraft) => {
  Object.assign(draft, JSON.parse(JSON.stringify(next)) as MenuDraft);
};

// The form is reset from the server only when a menu is loaded or saved: a
// photo upload answers with the menu too, and must not undo unsaved edits.

/* ── courses ─────────────────────────────────────────────────────────── */

const courseKeys = new WeakMap<object, string>();
let nextKey = 0;
const courseKey = (course: object) => {
  if (!courseKeys.has(course)) courseKeys.set(course, `course-${nextKey++}`);
  return courseKeys.get(course)!;
};

const addCourse = () => draft.groups.push(emptyGroup());

const moveCourse = (i: number, by: -1 | 1) => {
  const j = i + by;
  if (j < 0 || j >= draft.groups.length) return;
  [draft.groups[i], draft.groups[j]] = [draft.groups[j], draft.groups[i]];
};

const removeCourse = (i: number) => draft.groups.splice(i, 1);

/* ── checks: the editor's own first, then the server's ───────────────── */

const tried = ref(false);
const problems = computed(() => draftProblems(draft));

/** Messages by place: the editor's once a save was tried, and whatever the server answered. */
const messages = computed<Record<string, string>>(() => {
  const out: Record<string, string> = {};
  for (const [key, list] of Object.entries(fieldErrors.value)) {
    if (Array.isArray(list) && list[0]) out[key.replace(/_choices$/, '').replace(/\.(min|max)$/, '.choices')] = list[0];
  }
  if (tried.value) {
    for (const [path, key, params] of problems.value) out[path] ??= t(key, params ?? {});
  }
  return out;
});

const courseErrors = (i: number): Record<string, string> => {
  const prefix = `groups.${i}.`;
  const out: Record<string, string> = {};
  for (const [key, message] of Object.entries(messages.value)) {
    if (!key.startsWith(prefix)) continue;
    const rest = key.slice(prefix.length);
    out[/^(min|max)/.test(rest) ? 'choices' : rest] = message;
  }
  return out;
};

/* ── photo ───────────────────────────────────────────────────────────── */

const photoInput = ref<HTMLInputElement | null>(null);
const pendingPhoto = ref<File | null>(null);
const pendingPreview = ref<string | null>(null);
const photoError = ref<string | null>(null);

const onPhoto = async (e: Event) => {
  const file = (e.target as HTMLInputElement).files?.[0] ?? null;
  (e.target as HTMLInputElement).value = '';
  photoError.value = null;
  if (!file) return;
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
    photoError.value = t('menus.editor.photoType');
    return;
  }
  if (file.size > MENU_LIMITS.photoMb * 1024 * 1024) {
    photoError.value = t('menus.editor.photoSize', { mb: MENU_LIMITS.photoMb });
    return;
  }
  if (isNew.value) {
    // Uploaded right after the menu is created: a photo needs a menu to belong to.
    pendingPhoto.value = file;
    if (pendingPreview.value) URL.revokeObjectURL(pendingPreview.value);
    pendingPreview.value = URL.createObjectURL(file);
    return;
  }
  if (await editor.uploadPhoto(id.value, file)) notification.success(t('menus.editor.photoSaved'));
};

const removePhoto = async () => {
  if (isNew.value) {
    pendingPhoto.value = null;
    if (pendingPreview.value) URL.revokeObjectURL(pendingPreview.value);
    pendingPreview.value = null;
    return;
  }
  if (await editor.removePhoto(id.value)) notification.success(t('menus.editor.photoRemoved'));
};

const photoUrl = computed(() => pendingPreview.value ?? menu.value?.photo_url ?? null);

/* ── save ────────────────────────────────────────────────────────────── */

const save = async () => {
  tried.value = true;
  if (problems.value.length > 0 || !canManage.value) return;
  const saved = await editor.save(isNew.value ? null : id.value, draft);
  if (!saved) return;
  tried.value = false;
  reset(draftOf(saved));
  if (isNew.value) {
    if (pendingPhoto.value) await editor.uploadPhoto(saved.id, pendingPhoto.value);
    pendingPhoto.value = null;
    notification.success(t('menus.editor.created'));
    await router.replace(`/settings/menus/${saved.id}`);
  } else {
    notification.success(t('menus.editor.saved'));
  }
};

const start = async () => {
  tried.value = false;
  if (isNew.value) {
    menu.value = null;
    reset(emptyMenu());
  } else {
    await editor.load(id.value);
    if (menu.value) reset(draftOf(menu.value));
  }
};

onMounted(start);
watch(id, (next, previous) => {
  // After creating, the route moves to the new id: the menu is already loaded.
  if (previous === 'new' && menu.value?.id === next) return;
  start();
});
onBeforeUnmount(() => { if (pendingPreview.value) URL.revokeObjectURL(pendingPreview.value); });
</script>

<template>
  <div class="pb-16">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" to="/settings/menus">{{ t('menus.list.title') }}</v-btn>

    <v-progress-linear v-if="loading" indeterminate class="mb-2" />
    <v-alert v-if="notFound" type="info" variant="tonal">{{ t('menus.editor.notFound') }}</v-alert>

    <template v-else-if="isNew || menu">
      <div class="d-flex align-center flex-wrap ga-2 mb-4">
        <h1 class="text-h4 font-weight-bold" data-testid="menu-heading">{{ isNew ? t('menus.editor.newTitle') : menu?.name }}</h1>
        <v-chip v-if="menu && !menu.is_active" size="small" variant="tonal">{{ t('menus.list.retiredChip') }}</v-chip>
        <v-spacer />
        <v-btn v-if="canManage" color="primary" variant="flat" prepend-icon="mdi-content-save-outline" :loading="saving" data-testid="menu-save" @click="save">
          {{ t('common.actions.save') }}
        </v-btn>
      </div>

      <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable data-testid="menu-error" @click:close="error = null">{{ error }}</v-alert>
      <v-alert v-else-if="tried && problems.length" type="warning" variant="tonal" density="compact" class="mb-4" data-testid="menu-problems">
        {{ t('menus.editor.fixFirst', { n: problems.length }, problems.length) }}
      </v-alert>

      <v-row>
        <v-col cols="12" md="5">
          <v-card elevation="0" border class="mb-4">
            <v-card-text>
              <v-text-field
                v-model="draft.name"
                :label="t('common.labels.name') + ' *'"
                :counter="MENU_LIMITS.name"
                :error-messages="messages.name"
                variant="outlined"
                density="compact"
                :disabled="!canManage"
                data-testid="menu-name"
              />
              <v-textarea
                :model-value="draft.description ?? ''"
                :label="t('common.labels.description')"
                :counter="MENU_LIMITS.description"
                :error-messages="messages.description"
                rows="3"
                auto-grow
                variant="outlined"
                density="compact"
                :disabled="!canManage"
                data-testid="menu-description"
                @update:model-value="(v: string) => (draft.description = v)"
              />
              <v-text-field
                :model-value="draft.price_per_person ?? ''"
                :label="t('menus.fields.pricePerPerson')"
                :error-messages="messages.price_per_person"
                type="number"
                min="0"
                step="0.01"
                variant="outlined"
                density="compact"
                :disabled="!canManage"
                data-testid="menu-price"
                @update:model-value="(v: string) => (draft.price_per_person = v === '' ? null : v)"
              />
              <v-switch
                v-model="draft.for_children"
                :label="t('menus.fields.forChildren')"
                :hint="t('menus.fields.forChildrenHint')"
                persistent-hint
                color="primary"
                inset
                :disabled="!canManage"
                data-testid="menu-children"
              />
            </v-card-text>
          </v-card>

          <v-card elevation="0" border>
            <v-card-title class="text-subtitle-1">{{ t('menus.fields.photo') }}</v-card-title>
            <v-card-text>
              <v-img v-if="photoUrl" :src="photoUrl" max-height="220" cover class="rounded mb-3" data-testid="menu-photo" />
              <p v-else class="text-body-2 text-medium-emphasis">{{ t('menus.editor.noPhoto') }}</p>
              <v-alert v-if="photoError" type="error" variant="tonal" density="compact" class="mb-2">{{ photoError }}</v-alert>
              <input ref="photoInput" type="file" accept="image/jpeg,image/png,image/webp" hidden data-testid="menu-photo-input" @change="onPhoto">
              <div v-if="canManage" class="d-flex ga-2">
                <v-btn size="small" variant="tonal" prepend-icon="mdi-image-plus" :loading="saving" @click="photoInput?.click()">
                  {{ photoUrl ? t('menus.editor.replacePhoto') : t('menus.editor.addPhoto') }}
                </v-btn>
                <v-btn v-if="photoUrl" size="small" variant="text" color="error" prepend-icon="mdi-delete-outline" @click="removePhoto">{{ t('menus.editor.removePhoto') }}</v-btn>
              </div>
              <p class="text-caption text-medium-emphasis mt-2 mb-0">{{ t('menus.editor.photoHint', { mb: MENU_LIMITS.photoMb }) }}</p>
            </v-card-text>
          </v-card>
        </v-col>

        <v-col cols="12" md="7">
          <div class="d-flex align-center mb-2">
            <h2 class="text-h6">{{ t('menus.editor.courses') }}</h2>
            <v-spacer />
            <v-btn v-if="canManage" size="small" variant="tonal" prepend-icon="mdi-plus" data-testid="course-add" @click="addCourse">{{ t('menus.editor.addCourse') }}</v-btn>
          </div>
          <MenuCourseEditor
            v-for="(course, i) in draft.groups"
            :key="course.id ?? courseKey(course)"
            :course="course"
            :index="i"
            :count="draft.groups.length"
            :disabled="!canManage"
            :errors="courseErrors(i)"
            @move="(by) => moveCourse(i, by)"
            @remove="removeCourse(i)"
          />
          <p v-if="!draft.groups.length" class="text-body-2 text-medium-emphasis">{{ t('menus.editor.noCourses') }}</p>
          <p class="text-caption text-medium-emphasis">{{ t('menus.editor.retireHint') }}</p>
        </v-col>
      </v-row>
    </template>
  </div>
</template>
