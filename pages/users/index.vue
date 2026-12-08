<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import UiChildCard from '@/components/shared/UiChildCard.vue';
import UserAvatar from '@/components/shared/UserAvatar.vue';
// Explicit, not auto-imported: Nuxt derives the auto-import name from the
// DIRECTORY, so components/CustomFields/CustomFieldFormSection.vue would be
// `CustomFieldsCustomFieldFormSection`. A name that does not resolve renders
// nothing at all — no error, and `nuxt build` still passes.
import CustomFieldFormSection from '~/components/CustomFields/CustomFieldFormSection.vue';
import CustomFieldValue from '~/components/CustomFields/CustomFieldValue.vue';
import SortableHeader from '~/components/shared/SortableHeader.vue';

// Definir middleware de autenticação
definePageMeta({
  middleware: 'auth'
});

const { t } = useI18n();

// Usar o composable de usuários
const {
  formattedUsers,
  pagination,
  loading,
  error,
  loadUsers,
  nextPage,
  prevPage,
  goToPage,
  changePerPage,
  canGoNext,
  canGoPrev,
  pageNumbers,
  saving,
  customFields,
  customValues,
  fetchUser,
  updateUser,
  query,
  setQuery,
} = useUsers();

const notification = useNotification();

/** The edit form's own draft — core fields and the tenant's fields. */
const editName = ref('');
const customDraft = ref<Record<string, unknown>>({});
const loadingUser = ref(false);

// Filters — every one applied by the SERVER, over all users (CRM roadmap 2.3).
// This page used to filter the fifteen rows it had loaded, so a search for
// someone on page three answered "0 found". The role and department filters
// went with it: both compared against constants this page invented ('User',
// 'TI'), and a filter on a value nobody stored is not a filter.
const search = ref('');
const selectedStatus = ref<'all' | 'verified' | 'pending'>('all');
const showAddDialog = ref(false);
const showEditDialog = ref(false);
const showDeleteDialog = ref(false);
const selectedUser = ref<any>(null);

// Estados do chat
const showChatDialog = ref(false);
const selectedChatUser = ref<any>(null);

const statusOptions = computed(() => [
  { value: 'all', label: t('pages.users.allStatuses') },
  { value: 'verified', label: t('pages.users.statusActive') },
  { value: 'pending', label: t('pages.users.statusPending') }
]);

// Typed into, so it waits for a pause instead of querying on every key.
let searchTimer: ReturnType<typeof setTimeout> | null = null;
watch(search, (next) => {
  if (searchTimer) clearTimeout(searchTimer);
  searchTimer = setTimeout(() => setQuery({ search: (next ?? '').trim() }), 350);
});

watch(selectedStatus, (next) => {
  setQuery({ verified: next === 'all' ? null : next === 'verified' });
});

const onSort = ({ sort, direction }: { sort: string; direction: 'asc' | 'desc' }) => setQuery({ sort, direction });

/**
 * The tenant's own values for the row's one slot, joined to their
 * descriptors. `row.secondary` was declared by the users host since custom
 * fields shipped and drawn by nothing (CRM roadmap 2.4).
 */
const rowValues = (user: any) => ((user.custom ?? []) as any[])
  .map(value => ({ value, descriptor: customFields.value.find(f => f.field === value.field) }))
  .filter(pair => !!pair.descriptor && pair.value.text);

// Funções de ação
const addUser = () => {
  showAddDialog.value = true;
};

const editUser = async (user: any) => {
  selectedUser.value = { ...user };
  editName.value = user.name ?? '';
  customDraft.value = {};
  showEditDialog.value = true;

  // Fetched when the form OPENS, not on render. The read carries the field
  // context and this record's values together, so the form draws its controls
  // and fills them from one response.
  loadingUser.value = true;
  await fetchUser(user.id);
  loadingUser.value = false;
};

const saveUser = async () => {
  if (!selectedUser.value) return;

  const ignored = await updateUser(selectedUser.value.id, {
    name: editName.value,
    custom: customDraft.value,
  });

  if (ignored === null) return;

  if (ignored.length > 0) {
    // Dropped, not refused — a form loaded before somebody changed the
    // per-role rules must still be submittable, and a silent drop is the
    // failure this feature rejects everywhere else.
    notification.warning(t('pages.users.someFieldsIgnored', { count: ignored.length }));
  } else {
    notification.success(t('common.actions.save'));
  }

  showEditDialog.value = false;
  await loadUsers(pagination.value?.current_page ?? 1, pagination.value?.per_page ?? 15);
};

const deleteUser = (user: any) => {
  selectedUser.value = user;
  showDeleteDialog.value = true;
};

const confirmDelete = () => {
  if (selectedUser.value) {
    // Aqui você implementaria a chamada para deletar na API
    showDeleteDialog.value = false;
    selectedUser.value = null;
    // Recarregar usuários após deletar
    loadUsers(pagination.value?.current_page || 1, pagination.value?.per_page || 15);
  }
};

const toggleUserStatus = (user: any) => {
  // Aqui você implementaria a chamada para alterar status na API
  if (user.status === 'Ativo') {
    user.status = 'Pendente';
    user.statusColor = 'warning';
  } else {
    user.status = 'Ativo';
    user.statusColor = 'success';
  }
};

// Função para iniciar chat com usuário
const startChat = async (user: any) => {
  console.log('Iniciando chat com usuário:', user);
  selectedChatUser.value = user;
  showChatDialog.value = true;
};

const clearFilters = () => {
  search.value = '';
  selectedStatus.value = 'all';
};

// Carregar usuários quando a página for montada
onMounted(() => {
  loadUsers();
});
</script>

<template>
  <div>
    <!-- Header -->
    <v-row class="mb-4">
      <v-col cols="12">
        <div class="d-flex align-center justify-space-between">
          <div>
            <h1 class="text-h4 font-weight-bold">{{ t('pages.users.title') }}</h1>
            <p class="text-body-1 text-medium-emphasis">
              {{ t('pages.users.subtitle') }}
            </p>
          </div>
          <v-btn
            color="primary"
            prepend-icon="mdi-plus"
            @click="addUser"
            size="large"
          >
            {{ t('pages.users.addUser') }}
          </v-btn>
        </div>
      </v-col>
    </v-row>

    <!-- Filtros -->
    <v-row class="mb-6">
      <v-col cols="12">
        <UiChildCard :title="t('pages.users.filters')">
          <v-row>
            <v-col cols="12" md="6">
              <v-text-field
                v-model="search"
                :label="t('pages.users.searchPlaceholder')"
                prepend-inner-icon="mdi-magnify"
                variant="outlined"
                density="compact"
                clearable
              />
            </v-col>
            <v-col cols="12" md="3">
              <v-select
                v-model="selectedStatus"
                :items="statusOptions"
                item-title="label"
                item-value="value"
                :label="t('common.labels.status')"
                variant="outlined"
                density="compact"
              />
            </v-col>
          </v-row>
          <v-row>
            <v-col cols="12">
              <div class="d-flex gap-2">
                <v-btn
                  variant="outlined"
                  @click="clearFilters"
                  prepend-icon="mdi-refresh"
                >
                  {{ t('common.actions.clearFilters') }}
                </v-btn>
                <v-chip
                  color="primary"
                  variant="tonal"
                  class="ml-auto"
                >
                  {{ t('pages.users.usersFound', { count: pagination?.total ?? 0 }) }}
                </v-chip>
              </div>
            </v-col>
          </v-row>
        </UiChildCard>
      </v-col>
    </v-row>

    <!-- Loading -->
    <v-row v-if="loading">
      <v-col cols="12">
        <UiChildCard>
          <div class="d-flex justify-center align-center py-8">
            <v-progress-circular indeterminate color="primary" size="64"></v-progress-circular>
          </div>
        </UiChildCard>
      </v-col>
    </v-row>

    <!-- Erro -->
    <v-row v-else-if="error">
      <v-col cols="12">
        <UiChildCard>
          <v-alert type="error" variant="tonal" class="mb-0">
            {{ error }}
          </v-alert>
        </UiChildCard>
      </v-col>
    </v-row>

    <!-- Tabela de Usuários -->
    <v-row v-else>
      <v-col cols="12">
        <UiChildCard :title="t('pages.users.listTitle')">
          <v-table fixed-header height="600px">
            <thead>
              <tr>
                <th class="text-left">
                  <SortableHeader :label="t('pages.users.tableUser')" column="name" :sort="query.sort" :direction="query.direction" @sort="onSort" />
                </th>
                <th class="text-left">
                  <SortableHeader :label="t('common.labels.email')" column="email" :sort="query.sort" :direction="query.direction" @sort="onSort" />
                </th>
                <th class="text-left">{{ t('common.labels.status') }}</th>
                <th class="text-left">{{ t('common.labels.lastLogin') }}</th>
                <th class="text-left">
                  <SortableHeader :label="t('common.labels.createdAt')" column="created_at" :sort="query.sort" :direction="query.direction" @sort="onSort" />
                </th>
                <th class="text-center">{{ t('common.labels.actions') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="user in formattedUsers" :key="user.id">
                <td>
                  <div class="d-flex align-center">
                    <UserAvatar :name="user.name" :size="40" class="mr-3" />
                    <div>
                      <div class="font-weight-medium">{{ user.name }}</div>
                      <!-- `row.secondary`: under the name, which is what the
                           slot's own label promises the tenant. -->
                      <div v-if="rowValues(user).length" class="d-flex flex-wrap mt-1">
                        <CustomFieldValue
                          v-for="pair in rowValues(user)"
                          :key="pair.value.field"
                          :descriptor="pair.descriptor!"
                          :value="pair.value"
                        />
                      </div>
                    </div>
                  </div>
                </td>
                <td>{{ user.email }}</td>
                <td>
                  <v-chip
                    :color="user.statusColor"
                    variant="tonal"
                    size="small"
                  >
                    {{ user.status }}
                  </v-chip>
                </td>
                <td>{{ user.lastLogin }}</td>
                <td>{{ new Date(user.created_at).toLocaleDateString('pt-BR') }}</td>
                <td>
                  <div class="d-flex justify-center gap-1">
                    <v-btn
                      icon
                      size="small"
                      variant="text"
                      color="info"
                      @click="startChat(user)"
                      :title="t('pages.users.startChat')"
                    >
                      <v-icon>mdi-chat</v-icon>
                    </v-btn>
                    <v-btn
                      icon
                      size="small"
                      variant="text"
                      color="primary"
                      @click="editUser(user)"
                      :title="t('common.actions.edit')"
                    >
                      <v-icon>mdi-pencil</v-icon>
                    </v-btn>
                    <v-btn
                      icon
                      size="small"
                      variant="text"
                      :color="user.status === 'Ativo' ? 'warning' : 'success'"
                      @click="toggleUserStatus(user)"
                      :title="user.status === 'Ativo' ? t('common.actions.deactivate') : t('common.actions.activate')"
                    >
                      <v-icon>{{ user.status === 'Ativo' ? 'mdi-account-off' : 'mdi-account-check' }}</v-icon>
                    </v-btn>
                    <v-btn
                      icon
                      size="small"
                      variant="text"
                      color="error"
                      @click="deleteUser(user)"
                      :title="t('common.actions.delete')"
                    >
                      <v-icon>mdi-delete</v-icon>
                    </v-btn>
                  </div>
                </td>
              </tr>
            </tbody>
          </v-table>

          <!-- Paginação -->
          <div v-if="pagination" class="d-flex align-center justify-space-between mt-4">
            <div class="text-body-2 text-medium-emphasis">
              {{ t('pages.users.showingRange', { from: pagination.from, to: pagination.to, total: pagination.total }) }}
            </div>
            
            <div class="d-flex align-center gap-2">
              <!-- Itens por página -->
              <v-select
                :model-value="pagination.per_page"
                @update:model-value="changePerPage"
                :items="[10, 15, 25, 50]"
                variant="outlined"
                density="compact"
                hide-details
                style="width: 80px"
              />
              
              <!-- Navegação -->
              <v-btn
                icon
                variant="text"
                :disabled="!canGoPrev"
                @click="prevPage"
                :title="t('pages.users.previousPage')"
              >
                <v-icon>mdi-chevron-left</v-icon>
              </v-btn>
              
              <!-- Números das páginas -->
              <div class="d-flex gap-1">
                <v-btn
                  v-for="page in pageNumbers"
                  :key="page"
                  :color="page === pagination.current_page ? 'primary' : undefined"
                  variant="text"
                  size="small"
                  @click="goToPage(page)"
                >
                  {{ page }}
                </v-btn>
              </div>
              
              <v-btn
                icon
                variant="text"
                :disabled="!canGoNext"
                @click="nextPage"
                :title="t('pages.users.nextPage')"
              >
                <v-icon>mdi-chevron-right</v-icon>
              </v-btn>
            </div>
          </div>
        </UiChildCard>
      </v-col>
    </v-row>

    <!-- Dialog de Adicionar Usuário -->
    <v-dialog v-model="showAddDialog" max-width="600px">
      <v-card>
        <v-card-title class="text-h5">
          {{ t('pages.users.addDialogTitle') }}
        </v-card-title>
        <v-card-text>
          <p class="text-body-2 text-medium-emphasis">
            {{ t('pages.users.addDialogBody') }}
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn
            color="grey-darken-1"
            variant="text"
            @click="showAddDialog = false"
          >
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="primary"
            @click="showAddDialog = false"
          >
            {{ t('common.actions.create') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog de Editar Usuário -->
    <v-dialog v-model="showEditDialog" max-width="640px">
      <v-card>
        <v-card-title class="text-h5">
          {{ t('pages.users.editDialogTitle') }}
        </v-card-title>

        <v-card-text>
          <div v-if="loadingUser" class="d-flex justify-center py-6">
            <v-progress-circular indeterminate color="primary" />
          </div>

          <template v-else>
            <v-text-field
              v-model="editName"
              :label="t('pages.users.name')"
              variant="outlined"
              density="comfortable"
              maxlength="255"
            />

            <!--
              The e-mail is shown and not editable, and that is the line rather
              than an omission: it is the login identity and the target of the
              verification flow, so changing it is a re-verification. The
              backend refuses it here too.
            -->
            <v-text-field
              :model-value="selectedUser?.email"
              :label="t('pages.users.email')"
              :hint="t('pages.users.emailNotEditable')"
              persistent-hint
              variant="outlined"
              density="comfortable"
              readonly
              disabled
              class="mb-4"
            />

            <!--
              Whatever this tenant invented. The descriptors came with the read,
              already filtered to what this admin may see, so there is nothing
              to fetch and nothing to decide here.
            -->
            <CustomFieldFormSection
              :descriptors="customFields"
              :values="customValues"
              @update:draft="customDraft = $event"
            />
          </template>
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn
            color="grey-darken-1"
            variant="text"
            @click="showEditDialog = false"
          >
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="primary"
            :loading="saving"
            :disabled="loadingUser"
            @click="saveUser"
          >
            {{ t('common.actions.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog de Confirmação de Exclusão -->
    <v-dialog v-model="showDeleteDialog" max-width="400px">
      <v-card>
        <v-card-title class="text-h5">
          {{ t('pages.users.deleteDialogTitle') }}
        </v-card-title>
        <v-card-text>
          <p class="text-body-2">
            {{ t('pages.users.deleteDialogBody', { name: selectedUser?.name }) }}
          </p>
          <p class="text-caption text-medium-emphasis">
            {{ t('pages.users.deleteDialogWarning') }}
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn
            color="grey-darken-1"
            variant="text"
            @click="showDeleteDialog = false"
          >
            {{ t('common.actions.cancel') }}
          </v-btn>
          <v-btn
            color="error"
            @click="confirmDelete"
          >
            {{ t('common.actions.delete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Dialog de Chat -->
    <v-dialog v-model="showChatDialog" max-width="800px" persistent>
      <v-card class="chat-dialog-card">
        <v-card-title class="d-flex align-center justify-space-between pa-4">
          <div class="d-flex align-center gap-3">
            <v-avatar size="40" color="primary">
              <v-icon>mdi-account</v-icon>
            </v-avatar>
            <div>
              <div class="text-h6">{{ t('pages.users.chatWith', { name: selectedChatUser?.name }) }}</div>
              <div class="text-caption text-medium-emphasis">{{ selectedChatUser?.email }}</div>
            </div>
          </div>
          <v-btn
            icon
            variant="text"
            @click="showChatDialog = false"
            :title="t('common.actions.close')"
          >
            <v-icon>mdi-close</v-icon>
          </v-btn>
        </v-card-title>
        
        <v-card-text class="chat-dialog-content pa-0">
          <ChatInterface
            v-if="selectedChatUser"
            :key="selectedChatUser.id"
            :initial-chat="null"
            :initial-user="selectedChatUser"
            @close="showChatDialog = false"
          />
        </v-card-text>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.chat-dialog-card {
  height: 600px;
  display: flex;
  flex-direction: column;
}

.chat-dialog-content {
  flex: 1;
  overflow: hidden;
}
</style> 