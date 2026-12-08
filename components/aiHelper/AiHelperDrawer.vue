<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import AgentActionCard from '~/components/aiHelper/AgentActionCard.vue';
import type { ChatMessage } from '~/types/chat';

/**
 * The AI helper's conversation, in a drawer on the right.
 *
 * Messages are plain text (white-space: pre-wrap), never v-html: the text is
 * a model's output. Proposal cards come from the reply's metadata, by id.
 */
const { t } = useI18n();
const {
  open, helper, messages, waitingSince, loading, error,
  newConversation, send, attachImage,
} = useAiHelper();

const draft = ref('');
const scroller = ref<HTMLElement | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;

const elapsed = computed(() => {
  if (!waitingSince.value) return '';
  const seconds = Math.max(0, Math.floor((now.value - waitingSince.value) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
});

const suggestions = computed(() => [
  t('aiHelper.suggestions.role'),
  t('aiHelper.suggestions.appointment'),
  t('aiHelper.suggestions.pdf'),
]);

const actionIds = (message: ChatMessage): string[] =>
  (message.metadata?.agent_actions ?? []).map((a: { id: string }) => a.id);

const scrollToBottom = async () => {
  await nextTick();
  if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight;
};

const submit = async () => {
  const text = draft.value;
  if (!text.trim() || waitingSince.value) return;
  draft.value = '';
  await send(text);
};

const ask = (text: string) => {
  draft.value = text;
  submit();
};

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    submit();
  }
};

const pickImage = () => fileInput.value?.click();

const onFile = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (file) await attachImage(file);
};

watch(() => messages.value.length, scrollToBottom);
watch(waitingSince, (since) => {
  if (since && !ticker) {
    ticker = setInterval(() => { now.value = Date.now(); }, 1000);
  } else if (!since && ticker) {
    clearInterval(ticker);
    ticker = null;
  }
  scrollToBottom();
}, { immediate: true });
watch(open, (isOpen) => { if (isOpen) scrollToBottom(); });

onBeforeUnmount(() => { if (ticker) clearInterval(ticker); });
</script>

<template>
  <v-navigation-drawer
    v-model="open"
    location="right"
    temporary
    width="460"
    class="ai-helper-drawer"
  >
    <div class="d-flex flex-column fill-height">
      <div class="d-flex align-center pa-4 pb-3 ga-2 header">
        <v-avatar color="primary" variant="tonal" size="36">
          <v-icon icon="mdi-creation" size="20" />
        </v-avatar>
        <div class="flex-grow-1 header-text">
          <div class="text-subtitle-1 font-weight-bold">{{ t('aiHelper.title') }}</div>
          <div class="text-caption text-medium-emphasis text-truncate">{{ t('aiHelper.subtitle') }}</div>
        </div>
        <v-tooltip :text="t('aiHelper.newConversation')" location="bottom">
          <template #activator="{ props: tip }">
            <v-btn v-bind="tip" icon="mdi-plus-circle-outline" variant="text" size="small" :disabled="loading" @click="newConversation" />
          </template>
        </v-tooltip>
        <v-btn icon="mdi-close" variant="text" size="small" :aria-label="t('aiHelper.close')" @click="open = false" />
      </div>
      <v-divider />

      <div ref="scroller" class="flex-grow-1 overflow-y-auto pa-4 messages">
        <div v-if="loading" class="d-flex justify-center pa-6">
          <v-progress-circular indeterminate color="primary" />
        </div>

        <div v-else-if="!helper" class="text-body-2 text-medium-emphasis pa-2">
          {{ t('aiHelper.unavailable') }}
        </div>

        <template v-else-if="messages.length === 0 && !waitingSince">
          <p class="text-body-2 mb-4">{{ t('aiHelper.intro') }}</p>
          <div class="d-flex flex-column ga-2">
            <v-btn
              v-for="suggestion in suggestions"
              :key="suggestion"
              variant="tonal"
              color="primary"
              class="text-none justify-start suggestion"
              @click="ask(suggestion)"
            >{{ suggestion }}</v-btn>
          </div>
        </template>

        <template v-else>
          <div
            v-for="message in messages"
            :key="message.id"
            class="d-flex mb-3"
            :class="message.sender_type === 'assistant' ? 'justify-start' : 'justify-end'"
          >
            <div class="bubble-wrap" :class="message.sender_type">
              <div class="bubble text-body-2">{{ message.content }}</div>
              <AgentActionCard v-for="id in actionIds(message)" :key="id" :action-id="id" />
            </div>
          </div>

          <div v-if="waitingSince" class="d-flex align-center ga-2 text-body-2 text-medium-emphasis thinking">
            <v-progress-circular indeterminate size="16" width="2" color="primary" />
            <span>{{ t('aiHelper.thinking') }} {{ elapsed }}</span>
          </div>
          <div v-if="waitingSince" class="text-caption text-disabled mt-1">{{ t('aiHelper.slowHint') }}</div>
        </template>

        <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
      </div>

      <v-divider />
      <div class="pa-3 d-flex align-end ga-2">
        <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/gif" class="d-none" @change="onFile">
        <v-tooltip :text="t('aiHelper.attachImage')" location="top">
          <template #activator="{ props: tip }">
            <v-btn v-bind="tip" icon="mdi-paperclip" variant="text" size="small" :disabled="!helper || !!waitingSince" @click="pickImage" />
          </template>
        </v-tooltip>
        <v-textarea
          v-model="draft"
          :placeholder="t('aiHelper.placeholder')"
          :disabled="!helper"
          rows="1"
          max-rows="6"
          auto-grow
          hide-details
          density="compact"
          variant="outlined"
          counter="1000"
          maxlength="1000"
          @keydown="onKeydown"
        />
        <v-btn
          icon="mdi-send"
          color="primary"
          variant="flat"
          size="small"
          :disabled="!draft.trim() || !!waitingSince || !helper"
          :aria-label="t('aiHelper.send')"
          @click="submit"
        />
      </div>
    </div>
  </v-navigation-drawer>
</template>

<style scoped>
.ai-helper-drawer :deep(.v-navigation-drawer__content) { overflow: hidden; }
.messages { min-height: 0; }
/* Lets the subtitle truncate instead of pushing the buttons out of view. */
.header-text { min-width: 0; }
.bubble-wrap { max-width: 88%; }
.bubble-wrap.assistant { width: 88%; }
.bubble { white-space: pre-wrap; word-break: break-word; padding: 8px 12px; border-radius: 12px; }
.bubble-wrap.assistant .bubble { background: rgba(var(--v-theme-primary), 0.08); border-top-left-radius: 4px; }
.bubble-wrap.admin .bubble { background: rgb(var(--v-theme-primary)); color: rgb(var(--v-theme-on-primary)); border-top-right-radius: 4px; }
.suggestion { white-space: normal; height: auto !important; min-height: 36px; padding-top: 6px; padding-bottom: 6px; text-align: left; }
</style>
