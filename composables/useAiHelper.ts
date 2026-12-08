import { computed } from 'vue';
import { ChatService } from '~/services/ChatService';
import { FileRepository } from '~/infrastructure/repositories/FileRepository';
import { PUSHER_EVENTS } from '~/config/pusher-events';
import type { ChatMessage } from '~/types/chat';
import type { PusherMessageSentEvent } from '~/types/pusher';

// Module-level: one listener per page load, however many components call
// useAiHelper() (the top-bar button and the drawer both do).
let _listening = false;
let _pollTimer: ReturnType<typeof setInterval> | null = null;

/**
 * The AI helper in the top bar: one conversation with the agent profile
 * marked `is_panel_helper`.
 *
 * Its state is its own, NOT useChatManager's. That composable keeps the chat
 * widget's open conversation in global state, so reusing it here would swap the
 * widget's conversation for the helper's every time the drawer opened. The
 * helper's chat ids are published in `ai_helper_chat_ids` so the widget can
 * leave them alone (no toast, no unread badge, not in its list).
 *
 * Replies are slow on a local model — minutes for the first one after the
 * model loads — so a reply is waited for two ways: the Pusher event, and a
 * light poll while waiting, because a socket that dropped during a four-minute
 * wait would otherwise leave the drawer "thinking" forever.
 */
export const useAiHelper = () => {
  const chatService = new ChatService();
  const fileRepository = new FileRepository();
  const { assistants, aiAgentEnabled, loadAssistants } = useAssistants();
  const currentUser = useAuth().user;

  const open = useState<boolean>('ai_helper_open', () => false);
  const chatId = useState<string | null>('ai_helper_chat_id', () => null);
  const helperChatIds = useState<string[]>('ai_helper_chat_ids', () => []);
  const messages = useState<ChatMessage[]>('ai_helper_messages', () => []);
  const waitingSince = useState<number | null>('ai_helper_waiting_since', () => null);
  const loading = useState<boolean>('ai_helper_loading', () => false);
  const error = useState<string | null>('ai_helper_error', () => null);

  const helper = computed(() => assistants.value.find(a => a.is_panel_helper && a.is_active) ?? null);
  const available = computed(() => aiAgentEnabled.value && helper.value !== null);

  const rememberChat = (id: string) => {
    chatId.value = id;
    if (!helperChatIds.value.includes(id)) helperChatIds.value = [...helperChatIds.value, id];
  };

  const loadMessages = async () => {
    if (!chatId.value) return;
    // The endpoint answers with the latest 30, oldest first.
    messages.value = (await chatService.getChatMessages(chatId.value)).messages ?? [];

    const last = messages.value[messages.value.length - 1];
    if (last && last.sender_type === 'assistant') stopWaiting();
  };

  const startWaiting = () => {
    waitingSince.value = Date.now();
    if (_pollTimer) clearInterval(_pollTimer);
    _pollTimer = setInterval(() => { loadMessages().catch(() => {}); }, 15000);
  };

  const stopWaiting = () => {
    waitingSince.value = null;
    if (_pollTimer) {
      clearInterval(_pollTimer);
      _pollTimer = null;
    }
  };

  const listen = () => {
    const { $echo } = useNuxtApp() as any;
    const user = currentUser.value as any;
    if (_listening || !$echo || !user) return;
    _listening = true;

    // The same personal channel useChatManager subscribes to; pusher-js runs
    // every callback bound to an event, so this adds a listener rather than
    // replacing that one.
    $echo.private(user.channel ?? `user.admin.${user.id}`)
      .listen(`.${PUSHER_EVENTS.MESSAGE_SENT}`, (event: PusherMessageSentEvent) => {
        if (event.chat_id !== chatId.value) return;
        loadMessages().catch(() => {});
      });
  };

  /** Opens the drawer on the latest conversation with the helper, creating one if needed. */
  const openHelper = async () => {
    open.value = true;
    error.value = null;
    await loadAssistants();
    if (!helper.value) return;
    listen();

    if (chatId.value) {
      await loadMessages().catch(() => {});
      return;
    }

    loading.value = true;
    try {
      const chat = await chatService.createPrivateChat(helper.value.id, 'assistant', false);
      rememberChat(chat.id);
      await loadMessages();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    } finally {
      loading.value = false;
    }
  };

  const newConversation = async () => {
    if (!helper.value) return;
    loading.value = true;
    error.value = null;
    try {
      const chat = await chatService.createPrivateChat(helper.value.id, 'assistant', true);
      rememberChat(chat.id);
      messages.value = [];
      stopWaiting();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    } finally {
      loading.value = false;
    }
  };

  const send = async (content: string) => {
    const text = content.trim();
    if (!text || !chatId.value) return;
    error.value = null;
    try {
      await chatService.sendMessageToChat(chatId.value, text);
      startWaiting();
      await loadMessages();
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      stopWaiting();
    }
  };

  /**
   * Uploads an image to Files (folder `ai-helper`) and tells the helper its
   * id, which is what create_pdf_template takes as a logo. The chat itself has
   * no attachments; the file id in plain text is the whole mechanism.
   */
  const attachImage = async (file: File) => {
    error.value = null;
    try {
      const uploaded = (await fileRepository.uploadFile(file, 'ai-helper')).data;
      await send(`[image attached: ${uploaded.original_name} · file_id=${uploaded.id}]`);
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
    }
  };

  return {
    open,
    helper,
    available,
    messages,
    waitingSince,
    loading,
    error,
    helperChatIds,
    loadAssistants,
    openHelper,
    newConversation,
    send,
    attachImage,
    reload: loadMessages,
  };
};
