<script setup lang="ts">
import ImportPanel from '~/components/dataTransfer/ImportPanel.vue';
import ExportPanel from '~/components/dataTransfer/ExportPanel.vue';

/** Import & export (CRM roadmap Phase 3). */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t } = useI18n();
const { can } = usePermissions();

const tabs = computed(() => [
  ...(can('data-import') ? [{ key: 'import', label: t('dataTransfer.tabs.import'), icon: 'mdi-file-upload-outline' }] : []),
  ...(can('data-export') ? [{ key: 'export', label: t('dataTransfer.tabs.export'), icon: 'mdi-file-download-outline' }] : []),
]);

const tab = ref<string | null>(null);
watch(tabs, list => {
  if (!list.some(x => x.key === tab.value)) tab.value = list[0]?.key ?? null;
}, { immediate: true });
</script>

<template>
  <!-- Room at the bottom so the chat button never covers a row's action. -->
  <div class="pb-16">
    <v-row class="mb-2">
      <v-col cols="12">
        <h1 class="text-h4 font-weight-bold">{{ t('dataTransfer.title') }}</h1>
        <p class="text-body-1 text-medium-emphasis">{{ t('dataTransfer.subtitle') }}</p>
      </v-col>
    </v-row>

    <v-alert v-if="!tabs.length" type="warning" variant="tonal">{{ t('dataTransfer.noAccess') }}</v-alert>

    <template v-else>
      <v-tabs v-model="tab" color="primary" class="mb-4">
        <v-tab v-for="item in tabs" :key="item.key" :value="item.key" :prepend-icon="item.icon">{{ item.label }}</v-tab>
      </v-tabs>

      <v-window v-model="tab">
        <v-window-item v-if="can('data-import')" value="import">
          <ImportPanel />
        </v-window-item>
        <v-window-item v-if="can('data-export')" value="export">
          <ExportPanel />
        </v-window-item>
      </v-window>
    </template>
  </div>
</template>
