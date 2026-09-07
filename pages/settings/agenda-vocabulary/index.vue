<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { AgendaStatusRow, AgendaTypeRow } from '~/types/agenda-vocabulary';

definePageMeta({ middleware: 'auth' });

const { t } = useI18n();
const { hasPermission } = usePermissions();
const { types, statuses, loading, saving, error, load, save, retire } = useAgendaVocabulary();

const canManage = computed(() => hasPermission('appointment-manage'));

const tab = ref<'types' | 'statuses'>('types');

/* ------------------------------------------------------------------ editing */

const editing = ref<Partial<AgendaTypeRow & AgendaStatusRow> | null>(null);
const editingKind = ref<'type' | 'status'>('type');
const dialogOpen = ref(false);

const openNew = (kind: 'type' | 'status') => {
  editingKind.value = kind;
  editing.value = kind === 'type'
    ? { label: '', color: '#2563EB', icon: '', blocks_time: true, default_duration_minutes: 60, is_active: true }
    : { label: '', color: '#6B7280', counts_as_confirmed: false, is_final: false, is_active: true };
  dialogOpen.value = true;
};

const openEdit = (kind: 'type' | 'status', row: AgendaTypeRow | AgendaStatusRow) => {
  editingKind.value = kind;
  // A copy, so cancelling leaves the table as it was.
  editing.value = { ...row };
  dialogOpen.value = true;
};

const submit = async () => {
  if (!editing.value?.label?.trim()) return;

  const payload = { ...editing.value };
  // Never sent. The backend ignores it anyway, but a screen that appears to
  // offer an editable handle teaches the wrong thing.
  delete payload.slug;

  if (await save(editingKind.value, payload, editing.value.id)) {
    dialogOpen.value = false;
    editing.value = null;
  }
};

/* ------------------------------------------------------------------ retiring */

const retiring = ref<{ kind: 'type' | 'status'; row: AgendaTypeRow | AgendaStatusRow } | null>(null);
const retiredKeeping = ref<number | null>(null);

const doRetire = async () => {
  if (!retiring.value) return;

  const keeping = await retire(retiring.value.kind, retiring.value.row.id);
  retiring.value = null;

  // Shown rather than swallowed: "hidden, and 42 appointments keep it" is a
  // different sentence from "deleted", and the person deserves the true one.
  if (keeping !== null) retiredKeeping.value = keeping;
};

const reactivate = async (kind: 'type' | 'status', row: AgendaTypeRow | AgendaStatusRow) => {
  await save(kind, { label: row.label, is_active: true }, row.id);
};

onMounted(() => load());
</script>

<template>
  <div>
    <h2 class="text-h5 mb-1">{{ t('agendaVocabulary.title') }}</h2>
    <p class="text-body-2 text-medium-emphasis mb-4">{{ t('agendaVocabulary.subtitle') }}</p>

    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable>{{ error }}</v-alert>

    <v-alert
      v-if="retiredKeeping !== null"
      type="info"
      variant="tonal"
      class="mb-4"
      closable
      @click:close="retiredKeeping = null"
    >
      {{ t('agendaVocabulary.retired', { count: retiredKeeping }) }}
    </v-alert>

    <v-card elevation="0" border>
      <v-tabs v-model="tab" density="compact">
        <v-tab value="types">{{ t('agendaVocabulary.types') }}</v-tab>
        <v-tab value="statuses">{{ t('agendaVocabulary.statuses') }}</v-tab>
      </v-tabs>

      <v-card-text>
        <v-progress-linear v-if="loading" indeterminate class="mb-4" />

        <div class="d-flex justify-end mb-3">
          <v-btn
            v-if="canManage"
            color="primary"
            variant="flat"
            size="small"
            @click="openNew(tab === 'types' ? 'type' : 'status')"
          >
            {{ tab === 'types' ? t('agendaVocabulary.addType') : t('agendaVocabulary.addStatus') }}
          </v-btn>
        </div>

        <v-window v-model="tab">
          <v-window-item value="types">
            <v-table>
              <tbody>
                <tr v-for="row in types" :key="row.id" :class="{ 'text-medium-emphasis': !row.is_active }">
                  <td style="width: 34px">
                    <span class="vocab-dot" :style="{ background: row.color ?? '#CBD5E1' }" />
                  </td>
                  <td>
                    {{ row.label }}
                    <v-chip v-if="!row.is_active" size="x-small" variant="tonal" class="ml-2">
                      {{ t('agendaVocabulary.hidden') }}
                    </v-chip>
                    <!-- The handle, shown because a seeder or an import addresses
                         it, and never editable. -->
                    <code class="text-caption text-medium-emphasis ml-2">{{ row.slug }}</code>
                  </td>
                  <td class="text-caption text-medium-emphasis">
                    <span v-if="row.default_duration_minutes">{{ row.default_duration_minutes }} min</span>
                    <span v-if="!row.blocks_time" class="ml-2">{{ t('agendaVocabulary.doesNotBlock') }}</span>
                  </td>
                  <td class="text-right">
                    <v-btn v-if="canManage" icon="mdi-pencil" size="small" variant="text" @click="openEdit('type', row)" />
                    <v-btn
                      v-if="canManage && row.is_active"
                      icon="mdi-eye-off"
                      size="small"
                      variant="text"
                      @click="retiring = { kind: 'type', row }"
                    />
                    <v-btn
                      v-else-if="canManage"
                      icon="mdi-eye"
                      size="small"
                      variant="text"
                      @click="reactivate('type', row)"
                    />
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-window-item>

          <v-window-item value="statuses">
            <v-table>
              <tbody>
                <tr v-for="row in statuses" :key="row.id" :class="{ 'text-medium-emphasis': !row.is_active }">
                  <td style="width: 34px">
                    <span class="vocab-dot" :style="{ background: row.color ?? '#CBD5E1' }" />
                  </td>
                  <td>
                    {{ row.label }}
                    <v-chip v-if="!row.is_active" size="x-small" variant="tonal" class="ml-2">
                      {{ t('agendaVocabulary.hidden') }}
                    </v-chip>
                    <code class="text-caption text-medium-emphasis ml-2">{{ row.slug }}</code>
                  </td>
                  <td>
                    <v-chip v-if="row.counts_as_confirmed" size="x-small" color="success" variant="tonal" class="mr-1">
                      {{ t('agendaVocabulary.countsAsConfirmed') }}
                    </v-chip>
                    <v-chip v-if="row.is_final" size="x-small" variant="tonal">
                      {{ t('agendaVocabulary.isFinal') }}
                    </v-chip>
                  </td>
                  <td class="text-right">
                    <v-btn v-if="canManage" icon="mdi-pencil" size="small" variant="text" @click="openEdit('status', row)" />
                    <v-btn
                      v-if="canManage && row.is_active"
                      icon="mdi-eye-off"
                      size="small"
                      variant="text"
                      @click="retiring = { kind: 'status', row }"
                    />
                    <v-btn
                      v-else-if="canManage"
                      icon="mdi-eye"
                      size="small"
                      variant="text"
                      @click="reactivate('status', row)"
                    />
                  </td>
                </tr>
              </tbody>
            </v-table>
          </v-window-item>
        </v-window>
      </v-card-text>
    </v-card>

    <!-- Edit / create -->
    <v-dialog v-model="dialogOpen" max-width="560">
      <v-card v-if="editing">
        <v-card-title class="text-subtitle-1">
          {{ editing.id ? t('common.actions.edit') : t('agendaVocabulary.addNew') }}
        </v-card-title>

        <v-card-text>
          <v-text-field
            v-model="editing.label"
            :label="t('agendaVocabulary.label')"
            variant="outlined"
            density="comfortable"
            class="mb-3"
            hide-details="auto"
          />

          <v-text-field
            v-model="editing.color"
            :label="t('agendaVocabulary.color')"
            type="color"
            variant="outlined"
            density="comfortable"
            class="mb-3"
            hide-details="auto"
          />

          <template v-if="editingKind === 'type'">
            <v-text-field
              v-model.number="editing.default_duration_minutes"
              :label="t('agendaVocabulary.duration')"
              type="number"
              min="1"
              max="1440"
              variant="outlined"
              density="comfortable"
              class="mb-3"
              hide-details="auto"
            />
            <v-switch
              v-model="editing.blocks_time"
              :label="t('agendaVocabulary.blocksTime')"
              :hint="t('agendaVocabulary.blocksTimeHelp')"
              persistent-hint
              color="primary"
              density="compact"
            />
          </template>

          <template v-else>
            <v-switch
              v-model="editing.counts_as_confirmed"
              :label="t('agendaVocabulary.countsAsConfirmed')"
              :hint="t('agendaVocabulary.countsAsConfirmedHelp')"
              persistent-hint
              color="primary"
              density="compact"
            />
            <v-switch
              v-model="editing.is_final"
              :label="t('agendaVocabulary.isFinal')"
              :hint="t('agendaVocabulary.isFinalHelp')"
              persistent-hint
              color="primary"
              density="compact"
            />
          </template>
        </v-card-text>

        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialogOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn
            color="primary"
            variant="flat"
            :loading="saving"
            :disabled="!editing.label?.trim()"
            @click="submit"
          >
            {{ t('common.actions.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Retire -->
    <v-dialog v-model="retiring" max-width="460">
      <v-card v-if="retiring">
        <v-card-title class="text-subtitle-1">{{ t('agendaVocabulary.retireTitle') }}</v-card-title>
        <v-card-text>
          {{ t('agendaVocabulary.retireBody', { label: retiring.row.label }) }}
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="retiring = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="warning" variant="flat" @click="doRetire">{{ t('agendaVocabulary.retire') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.vocab-dot {
  display: inline-block;
  width: 12px;
  height: 12px;
  border-radius: 50%;
}
</style>
