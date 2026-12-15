<script setup lang="ts">
import { CrmService } from '~/services/CrmService';
import { ApiError } from '~/infrastructure/http/ApiClient';
import { crmErrorMessage, formatDateTime } from '~/utils/crm';
import type { ConversationMessage, ConversationOn, ConversationPage } from '~/types/crm';

/**
 * The conversation with the person (root docs/36): what they wrote in the
 * customer portal, and the staff's replies, which they read there.
 *
 * On a contact's page it is the whole thread. On a deal's page the server
 * may narrow it to that deal's messages (`scope: deal`) when the reader may
 * not read the contact. Live through Echo on `crm.contact.{id}`: the event
 * is only a signal, so the card reads the thread again and the server's
 * rules decide what it shows. Messages are marked read while the card is on
 * a visible tab.
 *
 * Hidden when there is nothing to show and nobody to write to: a contact
 * with no portal account and no message.
 */
const props = defineProps<{
  /** The contact the conversation belongs to; names the live channel. */
  contactId: string;
  /** Set on a deal's page: the thread is read and written through the deal. */
  dealId?: string;
  personName?: string | null;
}>();

const emit = defineEmits<{ (e: 'changed'): void }>();

const MAX = 2000;

const { t, locale } = useI18n();
const { $echo } = useNuxtApp() as any;
const service = new CrmService();

const on = computed<ConversationOn>(() => (props.dealId ? { deal_id: props.dealId } : { contact_id: props.contactId }));

const page = ref<ConversationPage | null>(null);
const messages = ref<ConversationMessage[]>([]);
const hasMore = ref(false);
const loadingOlder = ref(false);
const sending = ref(false);
const error = ref<string | null>(null);
const draft = ref('');
const scroller = ref<HTMLElement | null>(null);

const visible = computed(() => page.value !== null && (messages.value.length > 0 || page.value.reply_blocked !== 'no_account'));
const personLabel = computed(() => props.personName || page.value?.contact.name || t('crm.conversation.customer'));

/** Oldest first; ids are time-ordered, so they settle a tie within a second. */
const byTime = (a: ConversationMessage, b: ConversationMessage) =>
  (a.sent_at ?? '').localeCompare(b.sent_at ?? '') || a.id.localeCompare(b.id);

const merge = (incoming: ConversationMessage[]) => {
  const byId = new Map(messages.value.map(m => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  messages.value = [...byId.values()].sort(byTime);
};

const atBottom = () => {
  const el = scroller.value;
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 40;
};

const scrollToBottom = async () => {
  await nextTick();
  const el = scroller.value;
  if (el) el.scrollTop = el.scrollHeight;
};

/** Read only what someone could actually see: the card, on a visible tab. */
const markReadIfSeen = async () => {
  if (!page.value?.unread || document.visibilityState !== 'visible') return;
  try {
    await service.markMessagesRead(on.value);
    if (page.value) page.value.unread = 0;
  } catch {
    // The count stays; the next refresh tries again.
  }
};

const refresh = async (first = false) => {
  const stick = first || atBottom();
  try {
    const latest = await service.listMessages(on.value);
    page.value = latest;
    if (first) {
      messages.value = [];
      hasMore.value = latest.has_more;
    }
    merge(latest.messages);
    error.value = null;
    if (stick) await scrollToBottom();
    await markReadIfSeen();
  } catch (e) {
    error.value = crmErrorMessage(e);
  }
};

const loadOlder = async () => {
  const oldest = messages.value[0];
  if (!oldest) return;
  loadingOlder.value = true;
  const before = scroller.value?.scrollHeight ?? 0;
  try {
    const older = await service.listMessages(on.value, oldest.id);
    hasMore.value = older.has_more;
    merge(older.messages);
    await nextTick();
    if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight - before;
  } catch (e) {
    error.value = crmErrorMessage(e);
  } finally {
    loadingOlder.value = false;
  }
};

const send = async () => {
  const body = draft.value.trim();
  if (!body || sending.value) return;
  sending.value = true;
  error.value = null;
  try {
    merge([await service.sendMessage(on.value, body)]);
    draft.value = '';
    await scrollToBottom();
    emit('changed');
  } catch (e) {
    error.value = crmErrorMessage(e);
    // 409 no_portal: the person lost access meanwhile; show why, not the box.
    if (e instanceof ApiError && e.status === 409) await refresh();
  } finally {
    sending.value = false;
  }
};

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    void send();
  }
};

const author = (m: ConversationMessage) =>
  m.direction === 'out' ? (m.author_name ?? t('crm.conversation.staff')) : personLabel.value;

/** Where a message from the person came in, when it was not the portal. */
const cameVia = (m: ConversationMessage) =>
  m.direction === 'in' && (m.via === 'platform' || m.via === 'form') ? t(`crm.conversation.via.${m.via}`) : null;

/* ── live ──────────────────────────────────────────────────────────────── */

let channel: string | null = null;

const listen = () => {
  const name = `crm.contact.${props.contactId}`;
  if (!$echo || channel === name) return;
  stopListening();
  channel = name;
  $echo.private(name).listen('.ConversationUpdated', async (event: { reason: string }) => {
    await refresh();
    if (event.reason === 'message') emit('changed');
  });
};

const stopListening = () => {
  if ($echo && channel) $echo.leave(channel);
  channel = null;
};

const onVisibility = () => {
  if (document.visibilityState === 'visible') void markReadIfSeen();
};

onMounted(() => {
  void refresh(true);
  listen();
  document.addEventListener('visibilitychange', onVisibility);
});

watch(() => [props.contactId, props.dealId], () => {
  page.value = null;
  void refresh(true);
  listen();
});

onBeforeUnmount(() => {
  stopListening();
  document.removeEventListener('visibilitychange', onVisibility);
});
</script>

<template>
  <v-card v-if="visible && page" elevation="0" border class="mb-4" data-testid="conversation" :data-scope="page.scope">
    <v-card-title class="d-flex align-center text-subtitle-1">
      <v-icon start size="small">mdi-forum-outline</v-icon>
      {{ t('crm.conversation.title') }}
      <v-chip v-if="page.unread" size="x-small" color="primary" variant="flat" class="ml-2" data-testid="conversation-unread">
        {{ t('crm.conversation.unread', { n: page.unread }) }}
      </v-chip>
    </v-card-title>

    <v-card-text>
      <v-alert v-if="page.scope === 'deal'" type="info" variant="tonal" density="compact" class="mb-3">
        {{ t('crm.conversation.scopeDeal') }}
      </v-alert>

      <div ref="scroller" class="conversation-scroll">
        <div v-if="hasMore" class="text-center mb-2">
          <v-btn size="small" variant="text" :loading="loadingOlder" data-testid="conversation-older" @click="loadOlder">
            {{ t('crm.conversation.older') }}
          </v-btn>
        </div>

        <p v-if="!messages.length" class="text-body-2 text-medium-emphasis mb-0">
          {{ t('crm.conversation.empty', { name: personLabel }) }}
        </p>

        <div
          v-for="m in messages"
          :key="m.id"
          class="bubble-row"
          :class="m.direction"
          data-testid="conversation-message"
          :data-direction="m.direction"
        >
          <div class="bubble">
            <div class="bubble-meta">{{ author(m) }} · {{ formatDateTime(m.sent_at, locale) }}</div>
            <div class="bubble-body">{{ m.body }}</div>
            <div v-if="m.deal_title || cameVia(m) || (m.direction === 'out' && m.read_at)" class="bubble-foot">
              <span v-if="cameVia(m)">{{ cameVia(m) }}</span>
              <span v-if="m.deal_title && page.scope === 'contact'"><v-icon size="12">mdi-handshake-outline</v-icon> {{ m.deal_title }}</span>
              <span v-if="m.direction === 'out' && m.read_at" data-testid="conversation-read">
                <v-icon size="12">mdi-check-all</v-icon> {{ t('crm.conversation.read') }}
              </span>
            </div>
          </div>
        </div>
      </div>

      <v-alert
        v-if="page.reply_blocked"
        type="info"
        variant="tonal"
        density="compact"
        class="mt-3"
        data-testid="conversation-blocked"
        :data-reason="page.reply_blocked"
      >
        {{ t(`crm.conversation.blocked.${page.reply_blocked}`, { name: personLabel }) }}
      </v-alert>

      <div v-else class="mt-3">
        <v-textarea
          v-model="draft"
          :placeholder="t('crm.conversation.placeholder', { name: personLabel })"
          rows="2"
          auto-grow
          max-rows="8"
          :counter="MAX"
          :maxlength="MAX"
          variant="outlined"
          density="compact"
          hide-details="auto"
          data-testid="conversation-input"
          @keydown="onKeydown"
        />
        <div class="d-flex align-center mt-2">
          <span class="text-caption text-medium-emphasis">{{ t('crm.conversation.sendHint', { name: personLabel }) }}</span>
          <v-spacer />
          <v-btn color="primary" prepend-icon="mdi-send" :disabled="!draft.trim()" :loading="sending" data-testid="conversation-send" @click="send">
            {{ t('crm.conversation.send') }}
          </v-btn>
        </div>
      </div>

      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-3">{{ error }}</v-alert>
    </v-card-text>
  </v-card>
</template>

<style scoped>
.conversation-scroll {
  max-height: 420px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-right: 4px;
}

.bubble-row {
  display: flex;
}

.bubble-row.out {
  justify-content: flex-end;
}

.bubble {
  max-width: 80%;
  border-radius: 12px;
  padding: 8px 12px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}

.bubble-row.out .bubble {
  background: rgba(var(--v-theme-primary), 0.12);
}

.bubble-meta {
  font-size: 0.75rem;
  opacity: 0.7;
  margin-bottom: 2px;
}

.bubble-body {
  white-space: pre-wrap;
  word-break: break-word;
}

.bubble-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 0.7rem;
  opacity: 0.7;
  margin-top: 4px;
}
</style>
