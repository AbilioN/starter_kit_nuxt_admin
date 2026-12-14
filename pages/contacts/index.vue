<script setup lang="ts">
import CustomFieldValue from '~/components/CustomFields/CustomFieldValue.vue';
import SortableHeader from '~/components/shared/SortableHeader.vue';
import ContactFormDialog from '~/components/crm/ContactFormDialog.vue';
import { formatDate, formatDateTime } from '~/utils/crm';
import type { ContactDraft, ContactRow, ContactSource } from '~/types/crm';

definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, locale } = useI18n();
const router = useRouter();
const { hasPermission } = usePermissions();
const { rows, pagination, customFields, loading, saving, error, query, load, setQuery, create } = useContacts();
const lookups = useCrmLookups();

const canCreate = computed(() => hasPermission('contact-create'));

/* ── filters, all applied by the server ─────────────────────────────── */

const search = ref('');
let timer: ReturnType<typeof setTimeout> | null = null;
watch(search, (next) => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => setQuery({ q: (next ?? '').trim() }), 350);
});

const assignedItems = computed(() => [
  { value: '', title: t('crm.common.everyone') },
  { value: 'me', title: t('crm.common.mine') },
  { value: 'none', title: t('crm.common.unassigned') },
  ...lookups.assignees.value.map(a => ({ value: a.id, title: a.name })),
]);

const sourceItems = computed(() => [
  { value: '', title: t('crm.common.any') },
  ...(['manual', 'import', 'platform', 'form', 'api'] as ContactSource[]).map(s => ({ value: s, title: t(`crm.contacts.sources.${s}`) })),
]);

const onSort = ({ sort, direction }: { sort: string; direction: 'asc' | 'desc' }) =>
  setQuery({ sort: sort as typeof query.value.sort, direction });

const rowValues = (row: ContactRow) => (row.custom ?? [])
  .map(value => ({ value, descriptor: customFields.value.find(f => f.field === value.field) }))
  .filter(pair => !!pair.descriptor && pair.value.text);

const open = (row: ContactRow) => {
  if (!row.masked) router.push(`/contacts/${row.id}`);
};

/* ── create ──────────────────────────────────────────────────────────── */

const dialog = ref(false);

const save = async (draft: ContactDraft) => {
  const contact = await create(draft);
  if (contact) {
    dialog.value = false;
    router.push(`/contacts/${contact.id}`);
  }
};

onMounted(() => {
  load();
  lookups.load();
});
</script>

<template>
  <div class="pb-16">
    <div class="d-flex align-center justify-space-between mb-4 flex-wrap ga-2">
      <div>
        <h1 class="text-h4 font-weight-bold">{{ t('crm.contacts.title') }}</h1>
        <p class="text-body-1 text-medium-emphasis">{{ t('crm.contacts.subtitle') }}</p>
      </div>
      <v-btn v-if="canCreate" color="primary" prepend-icon="mdi-plus" data-testid="contact-new" @click="dialog = true">
        {{ t('crm.contacts.new') }}
      </v-btn>
    </div>

    <v-card elevation="0" border class="mb-4">
      <v-card-text>
        <v-row dense>
          <v-col cols="12" md="5">
            <v-text-field
              v-model="search"
              :label="t('crm.contacts.search')"
              prepend-inner-icon="mdi-magnify"
              variant="outlined"
              density="compact"
              hide-details
              clearable
              data-testid="contact-search"
            />
          </v-col>
          <v-col cols="12" sm="4" md="3">
            <v-select
              :model-value="query.assigned"
              :items="assignedItems"
              :label="t('crm.common.assignedTo')"
              variant="outlined"
              density="compact"
              hide-details
              @update:model-value="setQuery({ assigned: $event ?? '' })"
            />
          </v-col>
          <v-col cols="6" sm="4" md="2">
            <v-select
              :model-value="query.source"
              :items="sourceItems"
              :label="t('crm.contacts.source')"
              variant="outlined"
              density="compact"
              hide-details
              @update:model-value="setQuery({ source: $event ?? '' })"
            />
          </v-col>
          <v-col cols="6" sm="4" md="2">
            <v-select
              :model-value="query.is_client"
              :items="[{ value: '', title: t('crm.common.any') }, { value: '1', title: t('crm.contacts.clients') }, { value: '0', title: t('crm.contacts.notClients') }]"
              :label="t('crm.contacts.client')"
              variant="outlined"
              density="compact"
              hide-details
              @update:model-value="setQuery({ is_client: $event ?? '' })"
            />
          </v-col>
        </v-row>
      </v-card-text>
    </v-card>

    <v-alert v-if="error && !dialog" type="error" variant="tonal" class="mb-4">{{ error }}</v-alert>

    <v-card elevation="0" border>
      <v-progress-linear v-if="loading" indeterminate />
      <v-table data-testid="contact-list">
        <thead>
          <tr>
            <th><SortableHeader :label="t('crm.contacts.fields.name')" column="name" :sort="query.sort" :direction="query.direction" @sort="onSort" /></th>
            <th>{{ t('crm.contacts.reach') }}</th>
            <th>{{ t('crm.common.assignedTo') }}</th>
            <th class="text-center">{{ t('crm.contacts.openDeals') }}</th>
            <th>{{ t('crm.contacts.lastActivity') }}</th>
            <th><SortableHeader :label="t('crm.common.created')" column="created_at" :sort="query.sort" :direction="query.direction" @sort="onSort" /></th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in rows"
            :key="row.id"
            :class="row.masked ? 'text-medium-emphasis' : 'crm-row'"
            data-testid="contact-row"
            @click="open(row)"
          >
            <td>
              <template v-if="row.masked">
                <v-icon size="16" class="mr-1">mdi-lock-outline</v-icon>{{ t('crm.common.private') }}
              </template>
              <template v-else>
                <div class="font-weight-medium">
                  {{ row.name }}
                  <v-chip v-if="row.is_client" size="x-small" color="success" variant="tonal" class="ml-1">{{ t('crm.contacts.clientChip') }}</v-chip>
                </div>
                <div v-if="row.organization" class="text-caption text-medium-emphasis">{{ row.organization }}</div>
                <div v-if="rowValues(row).length" class="d-flex flex-wrap mt-1">
                  <CustomFieldValue v-for="pair in rowValues(row)" :key="pair.value.field" :descriptor="pair.descriptor!" :value="pair.value" />
                </div>
              </template>
            </td>
            <td class="text-body-2">
              <div v-if="row.email">{{ row.email }}</div>
              <div v-if="row.phone" class="text-medium-emphasis">{{ row.phone }}</div>
            </td>
            <td class="text-body-2">{{ row.assigned_to ?? '—' }}</td>
            <td class="text-center">{{ row.masked ? '' : row.open_deals }}</td>
            <td class="text-body-2">{{ formatDateTime(row.last_activity_at, locale) || '—' }}</td>
            <td class="text-body-2">{{ formatDate(row.created_at, locale) }}</td>
          </tr>
          <tr v-if="!loading && !rows.length">
            <td colspan="6" class="text-center text-medium-emphasis py-8">{{ t('crm.contacts.empty') }}</td>
          </tr>
        </tbody>
      </v-table>

      <div v-if="pagination && pagination.last_page > 1" class="d-flex justify-space-between align-center pa-3">
        <span class="text-body-2 text-medium-emphasis">{{ t('crm.common.range', { from: pagination.from, to: pagination.to, total: pagination.total }) }}</span>
        <v-pagination
          :model-value="pagination.current_page"
          :length="pagination.last_page"
          density="compact"
          total-visible="7"
          @update:model-value="setQuery({ page: $event })"
        />
      </div>
    </v-card>

    <ContactFormDialog
      v-model="dialog"
      :contact="null"
      :assignees="lookups.assignees.value"
      :descriptors="[]"
      :values="[]"
      :saving="saving"
      :error="error"
      @save="save"
    />
  </div>
</template>

<style scoped>
.crm-row { cursor: pointer; }
.crm-row:hover { background: rgba(var(--v-theme-on-surface), 0.04); }
</style>
