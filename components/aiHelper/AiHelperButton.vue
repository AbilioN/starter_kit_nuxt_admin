<script setup lang="ts">
import { onMounted } from 'vue';

/**
 * The AI helper's entry point in the top bar, between the notification bell
 * and the language switcher. Shown only when the workspace has the AI agent
 * feature on and its plan includes a panel helper.
 */
const { t } = useI18n();
const { available, waitingSince, loadAssistants, openHelper } = useAiHelper();

onMounted(() => { loadAssistants(); });
</script>

<template>
  <v-tooltip v-if="available" :text="t('aiHelper.title')" location="bottom">
    <template #activator="{ props: tip }">
      <v-btn
        v-bind="tip"
        icon
        variant="text"
        size="small"
        class="text-primary"
        :aria-label="t('aiHelper.title')"
        @click="openHelper"
      >
        <v-badge :model-value="!!waitingSince" dot color="warning">
          <v-icon icon="mdi-creation" size="22" />
        </v-badge>
      </v-btn>
    </template>
  </v-tooltip>
</template>
