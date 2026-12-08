<script setup lang="ts">
import type { FilterPreset } from '~/types/agenda';

/**
 * Saved filters as buttons (CRM roadmap 2.2).
 *
 * "Cheap to build, and it is what stops people rebuilding the same filter
 * forty times a day." Published ones come first and carry a team icon; a
 * person's own follow. Every action on a preset is offered only when the
 * server said `can_edit` — a published preset is the team's, and changing it
 * is the publishing permission's business, whoever saved it.
 *
 * This component owns no data. The page loads the presets and performs every
 * save, so a failed request is reported in one place.
 */
const props = defineProps<{
  presets: readonly FilterPreset[];
  /** The preset whose filters are on screen right now, if any. */
  activeId: string | null;
  canManageShared: boolean;
  saving?: boolean;
}>();

const emit = defineEmits<{
  (e: 'apply', preset: FilterPreset): void;
  (e: 'save', payload: { name: string; shared: boolean }): void;
  (e: 'overwrite', preset: FilterPreset): void;
  (e: 'rename', payload: { preset: FilterPreset; name: string }): void;
  (e: 'share', payload: { preset: FilterPreset; shared: boolean }): void;
  (e: 'remove', preset: FilterPreset): void;
}>();

const { t } = useI18n();

// --- The one dialog, used for "save new" and "rename" ----------------------

const dialogOpen = ref(false);
const renaming = ref<FilterPreset | null>(null);
const draftName = ref('');
const draftShared = ref(false);

const openSave = () => {
  renaming.value = null;
  draftName.value = '';
  draftShared.value = false;
  dialogOpen.value = true;
};

const openRename = (preset: FilterPreset) => {
  renaming.value = preset;
  draftName.value = preset.name;
  dialogOpen.value = true;
};

const submit = () => {
  const name = draftName.value.trim();
  if (name === '') return;

  if (renaming.value) emit('rename', { preset: renaming.value, name });
  else emit('save', { name, shared: draftShared.value });

  dialogOpen.value = false;
};

const confirmRemove = ref<FilterPreset | null>(null);
</script>

<template>
  <div class="d-flex flex-wrap align-center ga-2">
    <v-icon icon="mdi-bookmark-outline" size="18" class="text-medium-emphasis" />

    <template v-for="preset in props.presets" :key="preset.id">
      <v-chip
        size="small"
        :variant="preset.id === props.activeId ? 'flat' : 'tonal'"
        :color="preset.is_shared ? 'primary' : undefined"
        :prepend-icon="preset.is_shared ? 'mdi-account-group-outline' : undefined"
        @click="emit('apply', preset)"
      >
        {{ preset.name }}

        <template v-if="preset.can_edit" #append>
          <v-menu>
            <template #activator="{ props: menu }">
              <v-icon v-bind="menu" icon="mdi-dots-vertical" size="14" class="ml-1" @click.stop />
            </template>
            <v-list density="compact" min-width="220">
              <v-list-item :title="t('agenda.presets.overwrite')" prepend-icon="mdi-content-save-outline" @click="emit('overwrite', preset)" />
              <v-list-item :title="t('agenda.presets.rename')" prepend-icon="mdi-pencil-outline" @click="openRename(preset)" />
              <v-list-item
                v-if="props.canManageShared"
                :title="preset.is_shared ? t('agenda.presets.unpublish') : t('agenda.presets.publish')"
                :prepend-icon="preset.is_shared ? 'mdi-account-off-outline' : 'mdi-account-group-outline'"
                @click="emit('share', { preset, shared: !preset.is_shared })"
              />
              <v-divider />
              <v-list-item :title="t('agenda.presets.remove')" prepend-icon="mdi-delete-outline" base-color="error" @click="confirmRemove = preset" />
            </v-list>
          </v-menu>
        </template>
      </v-chip>
    </template>

    <v-btn size="small" variant="text" prepend-icon="mdi-plus" :loading="props.saving" @click="openSave">
      {{ t('agenda.presets.save') }}
    </v-btn>

    <v-dialog v-model="dialogOpen" max-width="420">
      <v-card>
        <v-card-title class="text-h6">
          {{ renaming ? t('agenda.presets.rename') : t('agenda.presets.saveTitle') }}
        </v-card-title>
        <v-card-text>
          <p v-if="!renaming" class="text-body-2 text-medium-emphasis mb-4">{{ t('agenda.presets.saveHelp') }}</p>
          <v-text-field
            v-model="draftName"
            :label="t('agenda.presets.name')"
            :placeholder="t('agenda.presets.namePlaceholder')"
            maxlength="80" counter autofocus
            variant="outlined" density="compact"
            @keydown.enter.prevent="submit"
          />
          <!-- Offered only to someone who may publish, rather than offered to
               everyone and refused for most of them. -->
          <v-checkbox
            v-if="!renaming && props.canManageShared"
            v-model="draftShared"
            :label="t('agenda.presets.shareWithEveryone')"
            density="compact" hide-details
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="dialogOpen = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :disabled="draftName.trim() === ''" @click="submit">
            {{ t('common.actions.save') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog :model-value="confirmRemove !== null" max-width="420" @update:model-value="(v: boolean) => { if (!v) confirmRemove = null; }">
      <v-card v-if="confirmRemove">
        <v-card-title class="text-h6">{{ t('agenda.presets.removeTitle') }}</v-card-title>
        <v-card-text>
          {{ confirmRemove.is_shared
            ? t('agenda.presets.removeSharedBody', { name: confirmRemove.name })
            : t('agenda.presets.removeBody', { name: confirmRemove.name }) }}
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirmRemove = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" @click="emit('remove', confirmRemove); confirmRemove = null">
            {{ t('common.actions.delete') }}
          </v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
