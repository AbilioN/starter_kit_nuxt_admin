<script setup lang="ts">
import type { Resource, ResourceKind } from '~/types/plans';

definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, locale } = useI18n();
const router = useRouter();
const { hasPermission } = usePermissions();
const spaces = useSpaces();

const canManage = computed(() => hasPermission('resource-manage'));
const showRetired = ref(false);

const rows = computed(() => spaces.resources.value
  .filter(r => showRetired.value || r.is_active)
  .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)));

const kindItems = computed(() => (['space', 'item'] as ResourceKind[]).map(k => ({ value: k, title: t(`plans.resources.kinds.${k}`) })));

const area = (r: Resource) => (r.area_m2 === null || r.area_m2 === undefined || r.area_m2 === '' ? '—' : `${Number(r.area_m2).toLocaleString(locale.value)} m²`);

/* ── create / rename ─────────────────────────────────────────────────── */

const dialog = ref(false);
const editing = ref<Resource | null>(null);
const draft = reactive({ name: '', kind: 'space' as ResourceKind, description: '' });

const openNew = () => {
  editing.value = null;
  Object.assign(draft, { name: '', kind: 'space', description: '' });
  dialog.value = true;
};

const openRename = (r: Resource) => {
  editing.value = r;
  Object.assign(draft, { name: r.name, kind: r.kind, description: r.description ?? '' });
  dialog.value = true;
};

const save = async () => {
  const name = draft.name.trim();
  if (!name) return;
  const description = draft.description.trim() || null;
  if (editing.value) {
    if (await spaces.updateResource(editing.value.id, { name, description })) dialog.value = false;
    return;
  }
  const created = await spaces.createResource({ name, kind: draft.kind, description });
  if (created) {
    dialog.value = false;
    await router.push(`/settings/spaces/${created.id}`);
  }
};

onMounted(() => spaces.loadResources());
</script>

<template>
  <div class="pb-16">
    <div class="d-flex align-center flex-wrap ga-2 mb-1">
      <h2 class="text-h5">{{ t('plans.resources.title') }}</h2>
      <v-spacer />
      <v-btn variant="text" prepend-icon="mdi-shape-outline" to="/settings/spaces/catalogue" data-testid="spaces-catalogue">{{ t('plans.catalogue.title') }}</v-btn>
      <v-btn v-if="canManage" color="primary" variant="flat" prepend-icon="mdi-plus" data-testid="space-new" @click="openNew">{{ t('plans.resources.new') }}</v-btn>
    </div>
    <p class="text-body-2 text-medium-emphasis mb-4">{{ t('plans.resources.subtitle') }}</p>

    <v-alert v-if="spaces.error.value" type="error" variant="tonal" class="mb-4" closable @click:close="spaces.error.value = null">{{ spaces.error.value }}</v-alert>
    <v-progress-linear v-if="spaces.loading.value" indeterminate class="mb-2" />

    <v-card elevation="0" border>
      <v-table density="comfortable" data-testid="space-list">
        <thead>
          <tr>
            <th>{{ t('common.labels.name') }}</th>
            <th>{{ t('common.labels.type') }}</th>
            <th>{{ t('plans.resources.area') }}</th>
            <th>{{ t('plans.resources.layouts') }}</th>
            <th class="text-right">
              <v-checkbox v-model="showRetired" :label="t('plans.resources.showRetired')" density="compact" hide-details class="d-inline-flex" />
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-if="!spaces.loading.value && rows.length === 0">
            <td colspan="5" class="text-center text-medium-emphasis py-6">{{ t('plans.resources.empty') }}</td>
          </tr>
          <tr
            v-for="r in rows"
            :key="r.id"
            class="cursor-pointer"
            :class="{ 'text-medium-emphasis': !r.is_active }"
            :data-testid="`space-row-${r.name}`"
            @click="router.push(`/settings/spaces/${r.id}`)"
          >
            <td>
              {{ r.name }}
              <v-chip v-if="!r.is_active" size="x-small" variant="tonal" class="ml-1">{{ t('plans.retired') }}</v-chip>
              <div v-if="r.description" class="text-caption text-medium-emphasis text-truncate" style="max-width: 420px">{{ r.description }}</div>
            </td>
            <td>{{ t(`plans.resources.kinds.${r.kind}`) }}</td>
            <td>{{ r.kind === 'space' ? area(r) : '—' }}</td>
            <td>{{ r.kind === 'space' ? (r.layout_count ?? 0) : '—' }}</td>
            <td class="text-right text-no-wrap" @click.stop>
              <template v-if="canManage">
                <v-btn icon="mdi-pencil" size="x-small" variant="text" :title="t('plans.rename')" @click="openRename(r)" />
                <v-btn v-if="r.is_active" icon="mdi-eye-off" size="x-small" variant="text" :title="t('plans.retire')" :data-testid="`space-retire-${r.name}`" @click="spaces.retireResource(r.id)" />
                <v-btn v-else icon="mdi-eye" size="x-small" variant="text" :title="t('plans.reactivate')" @click="spaces.reactivateResource(r.id)" />
              </template>
            </td>
          </tr>
        </tbody>
      </v-table>
    </v-card>

    <v-dialog v-model="dialog" max-width="460">
      <v-card>
        <v-card-title>{{ editing ? t('plans.rename') : t('plans.resources.new') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="draft.name" :label="t('common.labels.name')" variant="outlined" density="compact" autofocus data-testid="space-name" />
          <v-select v-if="!editing" v-model="draft.kind" :items="kindItems" :label="t('common.labels.type')" :hint="t('plans.resources.kindHint')" persistent-hint variant="outlined" density="compact" class="mb-3" />
          <v-textarea v-model="draft.description" :label="t('common.labels.description')" variant="outlined" density="compact" rows="2" auto-grow />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="spaces.saving.value" :disabled="!draft.name.trim()" data-testid="space-save" @click="save">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
