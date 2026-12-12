<script setup lang="ts">
import type { ResourceDraft, SpaceLayout } from '~/types/plans';
import { formatDateTime } from '~/utils/crm';

definePageMeta({ middleware: ['auth'] });

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const notification = useNotification();
const { hasPermission } = usePermissions();
const spaces = useSpaces();

const id = computed(() => String(route.params.id));
const resource = computed(() => spaces.resource.value);
const canManage = computed(() => hasPermission('resource-manage'));
const isSpace = computed(() => resource.value?.kind === 'space');

const showRetired = ref(false);
const layouts = computed(() => (resource.value?.layouts ?? [])
  .filter(l => showRetired.value || l.is_active)
  .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name)));

/* ── the resource's own data ─────────────────────────────────────────── */

const form = reactive<Required<Pick<ResourceDraft, 'name' | 'description' | 'booking_unit' | 'buffer_before_minutes' | 'buffer_after_minutes' | 'default_hold_days' | 'customer_can_rearrange'>>>({
  name: '',
  description: '',
  booking_unit: 'day',
  buffer_before_minutes: 0,
  buffer_after_minutes: 0,
  default_hold_days: 7,
  customer_can_rearrange: false,
});

watch(resource, (r) => {
  if (!r) return;
  Object.assign(form, {
    name: r.name,
    description: r.description ?? '',
    booking_unit: r.booking_unit,
    buffer_before_minutes: r.buffer_before_minutes,
    buffer_after_minutes: r.buffer_after_minutes,
    default_hold_days: r.default_hold_days,
    customer_can_rearrange: !!r.customer_can_rearrange,
  });
}, { immediate: true });

const unitItems = computed(() => (['day', 'range'] as const).map(u => ({ value: u, title: t(`plans.resources.units.${u}`) })));

const saveData = async () => {
  if (!resource.value || !form.name?.trim()) return;
  const ok = await spaces.updateResource(resource.value.id, {
    name: form.name.trim(),
    description: form.description?.trim() || null,
    booking_unit: form.booking_unit,
    buffer_before_minutes: Number(form.buffer_before_minutes) || 0,
    buffer_after_minutes: Number(form.buffer_after_minutes) || 0,
    default_hold_days: Math.max(1, Number(form.default_hold_days) || 7),
    // An adaptable space (root docs/29 §5.5): only a room has a plan to rearrange.
    ...(isSpace.value ? { customer_can_rearrange: !!form.customer_can_rearrange } : {}),
  }, true);
  if (ok) notification.success(t('common.saved'));
};

/* ── layouts ─────────────────────────────────────────────────────────── */

const layoutDialog = ref(false);
const layoutEditing = ref<SpaceLayout | null>(null);
const layoutName = ref('');
const copyFrom = ref<string | null>(null);

const copyItems = computed(() => (resource.value?.layouts ?? [])
  .filter(l => l.is_active)
  .map(l => ({ value: l.id, title: l.name })));

const openNewLayout = () => {
  layoutEditing.value = null;
  layoutName.value = '';
  copyFrom.value = null;
  layoutDialog.value = true;
};

const openRenameLayout = (l: SpaceLayout) => {
  layoutEditing.value = l;
  layoutName.value = l.name;
  layoutDialog.value = true;
};

const saveLayout = async () => {
  const name = layoutName.value.trim();
  if (!name || !resource.value) return;
  if (layoutEditing.value) {
    if (await spaces.renameLayout(layoutEditing.value.id, name)) layoutDialog.value = false;
    return;
  }
  const created = await spaces.createLayout(resource.value.id, name, copyFrom.value);
  if (created) {
    layoutDialog.value = false;
    await router.push(`/settings/spaces/layouts/${created.id}`);
  }
};

const duplicate = (l: SpaceLayout) => spaces.duplicateLayout(l.id, t('plans.layouts.copyName', { name: l.name }));

onMounted(() => spaces.loadResource(id.value));
</script>

<template>
  <div class="pb-16">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" to="/settings/spaces" class="mb-2">{{ t('plans.resources.title') }}</v-btn>

    <v-alert v-if="spaces.error.value" type="error" variant="tonal" class="mb-4" closable @click:close="spaces.error.value = null">{{ spaces.error.value }}</v-alert>
    <v-progress-linear v-if="spaces.loading.value && !resource" indeterminate class="mb-2" />

    <template v-if="resource">
      <div class="d-flex align-center flex-wrap ga-2 mb-4">
        <h2 class="text-h5">{{ resource.name }}</h2>
        <v-chip size="small" variant="tonal">{{ t(`plans.resources.kinds.${resource.kind}`) }}</v-chip>
        <v-chip v-if="!resource.is_active" size="small" variant="tonal">{{ t('plans.retired') }}</v-chip>
        <v-spacer />
        <template v-if="canManage">
          <v-btn v-if="resource.is_active" variant="text" prepend-icon="mdi-eye-off" @click="spaces.retireResource(resource.id, true)">{{ t('plans.retire') }}</v-btn>
          <v-btn v-else variant="text" prepend-icon="mdi-eye" @click="spaces.reactivateResource(resource.id, true)">{{ t('plans.reactivate') }}</v-btn>
        </template>
      </div>

      <v-row>
        <v-col cols="12" md="5">
          <v-card elevation="0" border class="mb-4">
            <v-card-title class="text-subtitle-1">{{ t('plans.resources.data') }}</v-card-title>
            <v-card-text>
              <v-text-field v-model="form.name" :label="t('common.labels.name')" variant="outlined" density="compact" :disabled="!canManage" />
              <v-textarea v-model="form.description" :label="t('common.labels.description')" variant="outlined" density="compact" rows="2" auto-grow :disabled="!canManage" />
              <v-select v-model="form.booking_unit" :items="unitItems" :label="t('plans.resources.bookingUnit')" variant="outlined" density="compact" :disabled="!canManage" />
              <div class="d-flex ga-2">
                <v-text-field v-model.number="form.buffer_before_minutes" :label="t('plans.resources.bufferBefore')" type="number" min="0" :suffix="t('plans.resources.minutes')" variant="outlined" density="compact" :disabled="!canManage" />
                <v-text-field v-model.number="form.buffer_after_minutes" :label="t('plans.resources.bufferAfter')" type="number" min="0" :suffix="t('plans.resources.minutes')" variant="outlined" density="compact" :disabled="!canManage" />
              </div>
              <v-text-field v-model.number="form.default_hold_days" :label="t('plans.resources.holdDays')" :hint="t('plans.resources.holdDaysHint')" persistent-hint type="number" min="1" variant="outlined" density="compact" :disabled="!canManage" />
              <!-- Named in the help corpus (backend resources/help/en/portal.md, "Adaptable spaces"). -->
              <v-checkbox
                v-if="isSpace"
                v-model="form.customer_can_rearrange"
                :label="t('plans.resources.customerCanRearrange')"
                :hint="t('plans.resources.customerCanRearrangeHint')"
                persistent-hint
                density="compact"
                class="mt-2"
                :disabled="!canManage"
                data-testid="space-rearrange"
              />
            </v-card-text>
            <v-card-actions v-if="canManage">
              <v-spacer />
              <v-btn color="primary" variant="flat" :loading="spaces.saving.value" :disabled="!form.name?.trim()" data-testid="resource-save" @click="saveData">{{ t('common.actions.save') }}</v-btn>
            </v-card-actions>
          </v-card>
        </v-col>

        <v-col v-if="isSpace" cols="12" md="7">
          <v-card elevation="0" border class="mb-4" data-testid="structure-card">
            <v-card-title class="d-flex align-center text-subtitle-1">
              {{ t('plans.structure.title') }}
              <v-spacer />
              <v-btn size="small" variant="tonal" prepend-icon="mdi-floor-plan" :to="`/settings/spaces/${resource.id}/structure`" data-testid="structure-edit">
                {{ canManage ? t('plans.structure.edit') : t('plans.structure.view') }}
              </v-btn>
            </v-card-title>
            <v-card-text>
              <div class="text-body-2">
                <template v-if="resource.structure_version > 0">
                  {{ t('plans.structure.summary', { area: Number(resource.area_m2 ?? 0).toLocaleString(locale), version: resource.structure_version }) }}
                </template>
                <template v-else>{{ t('plans.structure.empty') }}</template>
              </div>
              <p class="text-caption text-medium-emphasis mt-1 mb-0">{{ t('plans.structure.hint') }}</p>
            </v-card-text>
          </v-card>

          <v-card elevation="0" border data-testid="layout-card">
            <v-card-title class="d-flex align-center text-subtitle-1">
              {{ t('plans.layouts.title') }}
              <v-spacer />
              <v-checkbox v-model="showRetired" :label="t('plans.resources.showRetired')" density="compact" hide-details class="mr-2" />
              <v-btn v-if="canManage" size="small" variant="tonal" prepend-icon="mdi-plus" data-testid="layout-new" @click="openNewLayout">{{ t('plans.layouts.new') }}</v-btn>
            </v-card-title>
            <v-table density="compact" data-testid="layout-list">
              <thead>
                <tr>
                  <th>{{ t('common.labels.name') }}</th>
                  <th>{{ t('plans.layouts.seated') }}</th>
                  <th>{{ t('plans.layouts.standing') }}</th>
                  <th>{{ t('plans.layouts.updated') }}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr v-if="layouts.length === 0">
                  <td colspan="5" class="text-center text-medium-emphasis py-4">{{ t('plans.layouts.empty') }}</td>
                </tr>
                <tr v-for="l in layouts" :key="l.id" :class="{ 'text-medium-emphasis': !l.is_active }" :data-testid="`layout-row-${l.name}`">
                  <td>
                    <NuxtLink :to="`/settings/spaces/layouts/${l.id}`" class="text-decoration-none">{{ l.name }}</NuxtLink>
                    <v-chip v-if="l.stale" size="x-small" color="warning" variant="tonal" class="ml-1" :title="t('plans.layouts.staleHint')">{{ t('plans.layouts.stale') }}</v-chip>
                    <v-chip v-if="!l.is_active" size="x-small" variant="tonal" class="ml-1">{{ t('plans.retired') }}</v-chip>
                  </td>
                  <td>{{ l.capacity_seated }}</td>
                  <td>{{ l.capacity_standing || '—' }}</td>
                  <td class="text-caption">{{ formatDateTime(l.updated_at, locale) }}</td>
                  <td class="text-right text-no-wrap">
                    <v-btn icon="mdi-floor-plan" size="x-small" variant="text" :title="t('plans.layouts.open')" :to="`/settings/spaces/layouts/${l.id}`" />
                    <template v-if="canManage">
                      <v-btn icon="mdi-content-copy" size="x-small" variant="text" :title="t('plans.editor.duplicate')" @click="duplicate(l)" />
                      <v-btn icon="mdi-pencil" size="x-small" variant="text" :title="t('plans.rename')" @click="openRenameLayout(l)" />
                      <v-btn v-if="l.is_active" icon="mdi-eye-off" size="x-small" variant="text" :title="t('plans.retire')" @click="spaces.retireLayout(l.id)" />
                      <v-btn v-else icon="mdi-eye" size="x-small" variant="text" :title="t('plans.reactivate')" @click="spaces.reactivateLayout(l.id)" />
                    </template>
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <v-dialog v-model="layoutDialog" max-width="440">
      <v-card>
        <v-card-title>{{ layoutEditing ? t('plans.rename') : t('plans.layouts.new') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="layoutName" :label="t('common.labels.name')" :placeholder="t('plans.layouts.namePlaceholder')" variant="outlined" density="compact" autofocus data-testid="layout-name" />
          <v-select v-if="!layoutEditing && copyItems.length > 0" v-model="copyFrom" :items="copyItems" :label="t('plans.layouts.copyFrom')" variant="outlined" density="compact" clearable />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="layoutDialog = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="spaces.saving.value" :disabled="!layoutName.trim()" data-testid="layout-save" @click="saveLayout">{{ t('common.actions.save') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
