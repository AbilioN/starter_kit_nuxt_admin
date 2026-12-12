<script setup lang="ts">
import type { Menu } from '~/types/menus';
import { formatMoney } from '~/utils/crm';

/**
 * Settings > Menus (root docs/30 §5.1): the tenant's menus, in the order the
 * clients see them. Drag a row (or use the arrows) to reorder; a menu is
 * retired, never deleted, since an event's selection may point at it.
 *
 * The help corpus (backend resources/help/en/menus.md) names this screen.
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, locale } = useI18n();
const router = useRouter();
const notification = useNotification();
const { hasPermission } = usePermissions();
const lookups = useCrmLookups();
const store = useMenus();
const { menus, loading, saving, error, includeRetired } = store;

const canManage = computed(() => hasPermission('menu-manage'));
const active = computed(() => menus.value.filter(m => m.is_active));

/* ── order: drag, or the arrows ──────────────────────────────────────── */

const dragging = ref<string | null>(null);
const over = ref<string | null>(null);

const moveTo = (id: string, targetId: string) => {
  const ids = active.value.map(m => m.id);
  const from = ids.indexOf(id);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return;
  ids.splice(to, 0, ids.splice(from, 1)[0]);
  store.reorder(ids);
};

const onDrop = (target: Menu) => {
  if (dragging.value) moveTo(dragging.value, target.id);
  dragging.value = null;
  over.value = null;
};

const shift = (menu: Menu, by: -1 | 1) => {
  const ids = active.value.map(m => m.id);
  const i = ids.indexOf(menu.id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  store.reorder(ids);
};

/* ── retire / bring back ─────────────────────────────────────────────── */

const retiring = ref<Menu | null>(null);

const doRetire = async () => {
  if (!retiring.value) return;
  const name = retiring.value.name;
  if (await store.retire(retiring.value.id)) notification.success(t('menus.list.retired', { name }));
  retiring.value = null;
};

const reactivate = async (menu: Menu) => {
  if (await store.reactivate(menu)) notification.success(t('menus.list.reactivated', { name: menu.name }));
};

const courseCount = (menu: Menu) => menu.groups.filter(g => g.is_active !== false).length;

watch(includeRetired, () => store.load());

onMounted(() => {
  store.load();
  lookups.load();
});
</script>

<template>
  <div class="pb-16">
    <div class="d-flex align-start flex-wrap ga-2 mb-4">
      <div>
        <h1 class="text-h4 font-weight-bold">{{ t('menus.list.title') }}</h1>
        <p class="text-body-1 text-medium-emphasis mb-0">{{ t('menus.list.subtitle') }}</p>
      </div>
      <v-spacer />
      <v-checkbox v-model="includeRetired" :label="t('menus.list.showRetired')" density="compact" hide-details class="mr-2 flex-grow-0" />
      <v-btn v-if="canManage" color="primary" variant="flat" prepend-icon="mdi-plus" to="/settings/menus/new" data-testid="menu-new">{{ t('menus.list.new') }}</v-btn>
    </div>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable @click:close="error = null">{{ error }}</v-alert>
    <v-progress-linear v-if="loading && !menus.length" indeterminate class="mb-2" />

    <v-card elevation="0" border>
      <v-list v-if="menus.length" lines="two" data-testid="menu-list">
        <v-list-item
          v-for="menu in menus"
          :key="menu.id"
          :class="{ 'text-medium-emphasis': !menu.is_active, 'menu-row--over': over === menu.id }"
          :draggable="canManage && menu.is_active"
          :data-testid="`menu-row-${menu.name}`"
          @dragstart="dragging = menu.id"
          @dragover.prevent="menu.is_active && (over = menu.id)"
          @dragleave="over = over === menu.id ? null : over"
          @drop.prevent="onDrop(menu)"
          @dragend="dragging = null; over = null"
          @click="router.push(`/settings/menus/${menu.id}`)"
        >
          <template #prepend>
            <v-icon v-if="canManage && menu.is_active" class="menu-row__handle mr-2" :title="t('menus.list.dragHint')">mdi-drag-vertical</v-icon>
            <v-avatar size="48" rounded="lg" :color="menu.photo_url ? undefined : 'grey-lighten-3'" class="mr-3">
              <v-img v-if="menu.photo_url" :src="menu.photo_url" cover />
              <v-icon v-else>mdi-silverware-fork-knife</v-icon>
            </v-avatar>
          </template>
          <v-list-item-title class="d-flex align-center flex-wrap ga-1">
            <span class="font-weight-medium">{{ menu.name }}</span>
            <v-chip v-if="menu.for_children" size="x-small" color="info" variant="tonal">{{ t('menus.fields.forChildren') }}</v-chip>
            <v-chip v-if="!menu.is_active" size="x-small" variant="tonal">{{ t('menus.list.retiredChip') }}</v-chip>
          </v-list-item-title>
          <v-list-item-subtitle>
            <span v-if="menu.price_per_person">{{ t('menus.list.perPerson', { price: formatMoney(menu.price_per_person, lookups.currency.value, locale) }) }} · </span>
            {{ t('menus.list.courses', { n: courseCount(menu) }, courseCount(menu)) }}
          </v-list-item-subtitle>
          <template v-if="canManage" #append>
            <div class="d-flex align-center" @click.stop>
              <template v-if="menu.is_active">
                <v-btn icon="mdi-arrow-up" size="x-small" variant="text" :disabled="saving || active[0]?.id === menu.id" :title="t('menus.list.up')" @click="shift(menu, -1)" />
                <v-btn icon="mdi-arrow-down" size="x-small" variant="text" :disabled="saving || active[active.length - 1]?.id === menu.id" :title="t('menus.list.down')" @click="shift(menu, 1)" />
                <v-btn icon="mdi-eye-off" size="x-small" variant="text" :title="t('menus.list.retire')" :data-testid="`menu-retire-${menu.name}`" @click="retiring = menu" />
              </template>
              <v-btn v-else icon="mdi-eye" size="x-small" variant="text" :title="t('menus.list.reactivate')" @click="reactivate(menu)" />
            </div>
          </template>
        </v-list-item>
      </v-list>
      <v-card-text v-else-if="!loading" class="text-center text-medium-emphasis py-8" data-testid="menu-empty">
        {{ t('menus.list.empty') }}
      </v-card-text>
    </v-card>

    <v-dialog :model-value="!!retiring" max-width="440" @update:model-value="retiring = null">
      <v-card v-if="retiring">
        <v-card-title>{{ t('menus.list.retireTitle', { name: retiring.name }) }}</v-card-title>
        <v-card-text>{{ t('menus.list.retireBody') }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="retiring = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :loading="saving" data-testid="menu-retire-confirm" @click="doRetire">{{ t('menus.list.retire') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.menu-row__handle { cursor: grab; }
.menu-row--over { box-shadow: inset 0 2px 0 rgb(var(--v-theme-primary)); }
</style>
