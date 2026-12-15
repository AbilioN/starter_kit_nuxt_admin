import { ref, computed, readonly, watch, onUnmounted } from 'vue';
import { ChatService } from '~/services/ChatService';
import type { ChatMessage, Chat, ChatsResponse } from '~/types/chat';
import type { PusherMessageSentEvent, PusherTypingEvent, PusherMessageReadEvent, PusherMessageEditedEvent, PusherMessageDeletedEvent, PusherChatCreatedEvent } from '~/types/pusher';
import { PUSHER_EVENTS } from '~/config/pusher-events';

// Module-level guard: prevents duplicate personal channel subscriptions across
// multiple useChatManager() calls (e.g. ChatWidget + ChatInterface both mounted).
let _subscribedPersonalChannel: string | null = null;
// Whose chat list has been fetched since login. Module-level, like the
// channel above: useChatManager() is called by several components, and the
// fetch must happen once per login, never once per call (a call-time side
// effect is what froze the chat in August, see useAuth).
let _listLoadedFor: string | null = null;

export const useChatManager = () => {
  // Globally shared via useState so every component instance (ChatWidget badge,
  // ChatInterface list, personal-channel callback) always sees the same state.
  const chats = useState<Chat[]>('chat_manager_chats', () => []);
  const currentChat = useState<Chat | null>('chat_manager_current_chat', () => null);
  // Written by useAiHelper; read here so the helper's replies stay in its drawer.
  const aiHelperChatIds = useState<string[]>('ai_helper_chat_ids', () => []);
  const messages = useState<ChatMessage[]>('chat_manager_messages', () => []);

  const loading = ref(false);
  const error = ref<string | null>(null);
  const pagination = ref<any>(null);

  // userId → display name for current chat typing indicators
  const typingUsers = ref<Map<string, string>>(new Map());
  let currentTypingChatId: string | null = null;

  const currentUser = useAuth().user;
  const chatService = new ChatService();
  const notification = useNotification();
  // Through the app instance, not useI18n(): the Echo callbacks below run
  // long after any component's setup.
  const t = (key: string, params?: Record<string, unknown>) => (useNuxtApp().$i18n as any).t(key, params) as string;

  // ── Personal channel (all MessageSent events across all chats) ──────────

  const subscribeToPersonalChannel = (channelName: string) => {
    const { $echo } = useNuxtApp() as any;
    if (!$echo || _subscribedPersonalChannel === channelName) return;

    _subscribedPersonalChannel = channelName;
    console.log('🔔 Subscribing to personal channel:', channelName);

    $echo.private(channelName)
      .listen('.MessageRead', (event: PusherMessageReadEvent) => {
        // Mark all messages in the chat as read when another participant reads
        if (currentChat.value?.id === event.chat_id) {
          messages.value = messages.value.map(m =>
            m.sender_id !== event.reader_id ? { ...m, is_read: true, read_at: event.read_at } : m
          );
        }
      })
      .listen('.MessageEdited', (event: PusherMessageEditedEvent) => {
        const idx = messages.value.findIndex(m => m.id === event.id);
        if (idx !== -1) {
          messages.value.splice(idx, 1, { ...messages.value[idx], content: event.content, edited_at: event.edited_at });
        }
      })
      .listen('.MessageDeleted', (event: PusherMessageDeletedEvent) => {
        const idx = messages.value.findIndex(m => m.id === event.id);
        if (idx !== -1) {
          messages.value.splice(idx, 1, { ...messages.value[idx], content: null });
        }
      })
      .listen(`.${PUSHER_EVENTS.MESSAGE_SENT}`, async (event: PusherMessageSentEvent) => {
        console.log('🔔 MessageSent on personal channel:', event);

        // The AI helper's conversations belong to its drawer (useAiHelper):
        // no toast, no unread count, no list refresh here.
        if (aiHelperChatIds.value.includes(event.chat_id)) return;

        // Deduplicate: ignore if message already in the active view
        if (messages.value.some(m => m.id === event.id)) return;

        let createdAt = event.created_at;
        try {
          if (createdAt && isNaN(new Date(createdAt).getTime())) {
            createdAt = new Date().toISOString();
          }
        } catch {
          createdAt = new Date().toISOString();
        }

        const newMessage: ChatMessage = {
          id: event.id,
          chat_id: event.chat_id,
          content: event.content,
          sender_id: event.sender_id,
          sender_type: event.sender_type,
          message_type: 'text',
          metadata: null,
          is_read: event.is_read,
          read_at: null,
          created_at: createdAt,
          updated_at: createdAt,
        };

        // Append to active chat and scroll
        if (currentChat.value?.id === event.chat_id) {
          messages.value.push(newMessage);
          window.dispatchEvent(new CustomEvent('scroll-to-bottom'));
        }

        const chatIndex = chats.value.findIndex(c => c.id === event.chat_id);

        if (chatIndex !== -1) {
          const isActive = currentChat.value?.id === event.chat_id;

          // Reactive splice so Vue detects the mutation
          chats.value.splice(chatIndex, 1, {
            ...chats.value[chatIndex],
            last_message: newMessage,
            unread_count: isActive
              ? chats.value[chatIndex].unread_count
              : (chats.value[chatIndex].unread_count || 0) + 1,
          });

          // Notify about the incoming message in a non-active chat
          if (!isActive) {
            const chatName = chatService.getChatDisplayName(chats.value[chatIndex]);
            const senderLabel = event.sender_type === 'user'
              ? 'Usuário'
              : event.sender_type === 'assistant'
                ? 'Agente IA'
                : 'Admin';
            const preview = event.content.length > 60
              ? event.content.slice(0, 60) + '…'
              : event.content;
            notification.info(`${chatName} — ${senderLabel}: ${preview}`, 5000);
          }
        } else {
          // Unknown chat_id: a private conversation someone just started with
          // us (those send no ChatCreated, they appear with their first
          // message). Fetch it so it shows up without a reload.
          const newChat = await mergeNewChatsFromServer(event.chat_id);
          if (newChat) {
            const chatName = chatService.getChatDisplayName(newChat);
            const preview = event.content.length > 60
              ? event.content.slice(0, 60) + '…'
              : event.content;
            notification.info(`${t('pages.chats.newConversation', { name: chatName })} — ${preview}`, 6000);
          }
        }
      })
      .listen(`.${PUSHER_EVENTS.CHAT_CREATED}`, async (event: PusherChatCreatedEvent) => {
        // A group we were put in, at creation or later. It may have no
        // message yet, so MessageSent would never have brought it.
        if (chats.value.some(c => c.id === event.chat_id)) return;
        const newChat = await mergeNewChatsFromServer(event.chat_id);
        if (newChat) {
          notification.info(t('pages.chats.newConversation', { name: chatService.getChatDisplayName(newChat) }), 6000);
        }
      });
  };

  /**
   * Fetches the first page of the list and puts any chat we did not have on
   * top, in the shape the server built for us (name and unread count depend
   * on the viewer). Returns the chat asked for, if it came back.
   */
  const mergeNewChatsFromServer = async (chatId: string): Promise<Chat | null> => {
    try {
      const response = await chatService.getChats(1);
      const existingIds = new Set(chats.value.map(c => c.id));
      const incoming = (response.chats ?? []).filter(c => !existingIds.has(c.id));
      if (incoming.length) chats.value = [...incoming, ...chats.value];
      return incoming.find(c => c.id === chatId) ?? null;
    } catch (err) {
      console.error('Failed to refresh the chat list for a new conversation:', err);
      return null;
    }
  };

  // ── Per-chat typing channel ─────────────────────────────────────────────

  const subscribeToTypingChannel = (chatId: string) => {
    const { $echo } = useNuxtApp() as any;
    if (!$echo || currentTypingChatId === chatId) return;

    console.log('🔔 Subscribing to typing channel for chat:', chatId);
    currentTypingChatId = chatId;
    typingUsers.value.clear();

    $echo.private(`chat.${chatId}`)
      .listenForWhisper('client-typing', (event: PusherTypingEvent) => {
        if (event.user_id !== currentUser.value?.id) {
          typingUsers.value.set(String(event.user_id), event.user_name);
        }
      })
      .listenForWhisper('client-stop-typing', (event: { user_id: string | number }) => {
        typingUsers.value.delete(String(event.user_id));
      });
  };

  const unsubscribeFromTypingChannel = (chatId: string) => {
    const { $echo } = useNuxtApp() as any;
    if (!$echo) return;
    console.log('🔔 Leaving typing channel for chat:', chatId);
    $echo.leave(`chat.${chatId}`);
    if (currentTypingChatId === chatId) {
      currentTypingChatId = null;
      typingUsers.value.clear();
    }
  };

  const sendTypingIndicator = (chatId: string) => {
    const { $echo } = useNuxtApp() as any;
    if (!$echo || !currentUser.value) return;
    $echo.private(`chat.${chatId}`).whisper('client-typing', {
      user_id: currentUser.value.id,
      user_name: currentUser.value.name,
      user_type: 'admin',
      chat_id: chatId,
    });
  };

  const sendStopTypingIndicator = (chatId: string) => {
    const { $echo } = useNuxtApp() as any;
    if (!$echo || !currentUser.value) return;
    $echo.private(`chat.${chatId}`).whisper('client-stop-typing', {
      user_id: currentUser.value.id,
      chat_id: chatId,
    });
  };

  // ── Chat operations ─────────────────────────────────────────────────────

  const loadChats = async (page: number = 1): Promise<void> => {
    loading.value = true;
    error.value = null;
    try {
      const response: ChatsResponse = await chatService.getChats(page);
      chats.value = response.chats || [];
      pagination.value = response.pagination;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to load chats';
      console.error('Load chats error:', err);
    } finally {
      loading.value = false;
    }
  };

  // ── Subscribe to personal channel when user is authenticated ───────────
  // Below loadChats on purpose: `immediate` runs this at once, and a const
  // declared after it would still be in its temporal dead zone.

  watch(
    () => currentUser.value,
    (adminUser) => {
      if (!adminUser) {
        _listLoadedFor = null;
        return;
      }
      // Fall back to derived channel name if the stored user object pre-dates
      // the channel field being added to the login response.
      const channel = adminUser.channel ?? `user.admin.${adminUser.id}`;
      subscribeToPersonalChannel(channel);

      // The list feeds the floating button's unread count. Fetched only when
      // the widget opened, the button said nothing after a login or a reload
      // however many messages were waiting.
      if (_listLoadedFor !== adminUser.id) {
        _listLoadedFor = adminUser.id;
        loadChats();
      }
    },
    { immediate: true },
  );


  const startChatWithUser = async (userId: string | number, userType: 'user' | 'admin' | 'assistant' = 'user', newConversation = false) => {
    loading.value = true;
    error.value = null;
    try {
      const chat = await chatService.createPrivateChat(userId, userType, newConversation);

      if (!chat?.id) throw new Error('Chat created without valid ID');

      const existingChat = chats.value.find(c => c.id === chat.id);
      if (!existingChat) chats.value.unshift(chat);

      currentChat.value = chat;

      if (currentTypingChatId !== null && currentTypingChatId !== chat.id) {
        unsubscribeFromTypingChannel(currentTypingChatId);
      }
      subscribeToTypingChannel(chat.id);

      return chat;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to start chat';
      console.error('Start chat error:', err);
      throw err;
    } finally {
      loading.value = false;
    }
  };

  const loadChatMessages = async (chatId: string, page: number = 1) => {
    loading.value = true;
    error.value = null;
    try {
      const response = await chatService.getChatMessages(chatId, page);
      if (page === 1) {
        messages.value = response.messages;
      } else {
        messages.value.unshift(...response.messages);
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to load messages';
      console.error('Load chat messages error:', err);
    } finally {
      loading.value = false;
    }
  };

  const replyTo = ref<ChatMessage | null>(null);

  const sendMessage = async (content: string) => {
    if (!currentChat.value?.id || !content.trim()) return;
    try {
      sendStopTypingIndicator(currentChat.value.id);
      const replyToId = replyTo.value?.id ?? null;
      const message = await chatService.sendMessageToChat(currentChat.value.id, content, replyToId);
      replyTo.value = null;
      if (currentChat.value) {
        currentChat.value.last_message = message;
        currentChat.value.unread_count = 0;
      }
      return message;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to send message';
      console.error('Send message error:', err);
      throw err;
    }
  };

  const editMessage = async (messageId: string, content: string) => {
    if (!currentChat.value?.id) return;
    try {
      await chatService.editMessage(currentChat.value.id, messageId, content);
      const idx = messages.value.findIndex(m => m.id === messageId);
      if (idx !== -1) {
        messages.value.splice(idx, 1, { ...messages.value[idx], content, edited_at: new Date().toISOString() });
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to edit message';
      throw err;
    }
  };

  const deleteMessage = async (messageId: string) => {
    if (!currentChat.value?.id) return;
    try {
      await chatService.deleteMessage(currentChat.value.id, messageId);
      const idx = messages.value.findIndex(m => m.id === messageId);
      if (idx !== -1) {
        messages.value.splice(idx, 1, { ...messages.value[idx], content: null });
      }
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to delete message';
      throw err;
    }
  };

  const searchUsers = async (query: string) => {
    if (!query.trim()) return [];
    return chatService.searchUsers(query);
  };

  const markCurrentChatAsRead = async () => {
    if (!currentChat.value?.id) return;
    try {
      await chatService.markChatAsRead(currentChat.value.id);
    } catch {
      // Non-critical
    }
  };

  const sendMessageToUser = async (content: string, userId: number, userType: 'user' | 'admin' = 'user') => {
    try {
      const response = await chatService.sendMessageToUser(content, userId, userType);
      const existingChat = chats.value.find(c => c.id === response.chat.id);
      if (!existingChat) chats.value.unshift(response.chat);
      currentChat.value = response.chat;
      return response;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to send message';
      console.error('Send message to user error:', err);
      throw err;
    }
  };

  const resetChat = () => {
    // Limpa o estado PRIMEIRO. Largar o canal do Pusher é um efeito colateral que
    // depende do Echo estar disponível (`useNuxtApp()` lança fora de contexto Nuxt,
    // e `$echo.leave` é código de terceiro) — se ele falhar, o chat ainda tem que
    // ter sido fechado, senão a UI trava numa conversa que não dá mais pra sair.
    currentChat.value = null;
    messages.value = [];

    // `selectChat()` só desinscreve o canal anterior quando enxerga um currentChat
    // — depois deste reset ele não enxerga, então sem isto a inscrição em
    // `chat.{id}` vazaria e seguiria alimentando o indicador de "digitando" de uma
    // conversa fechada.
    if (currentTypingChatId !== null) {
      try {
        unsubscribeFromTypingChannel(currentTypingChatId);
      } catch (err) {
        console.warn('Failed to leave typing channel on reset:', err);
        currentTypingChatId = null;
      }
    }
  };

  const selectChat = async (chat: Readonly<Chat>) => {
    const previousChatId = currentChat.value?.id;
    currentChat.value = { ...chat } as Chat;

    await loadChatMessages(chat.id);

    if (previousChatId !== undefined && previousChatId !== chat.id) {
      unsubscribeFromTypingChannel(previousChatId);
    }
    subscribeToTypingChannel(chat.id);
  };

  const testPusherConnection = () => {
    const { $echo } = useNuxtApp() as any;
    if (!$echo) {
      console.warn('Echo not available');
      notification.warning('Pusher não conectado');
      return;
    }
    const state = $echo.connector?.pusher?.connection?.state ?? 'unknown';
    console.log('✅ Pusher connection state:', state);
    notification.success(`Pusher: ${state}`);
  };

  const getChatDisplayName = (chat: Chat): string => chatService.getChatDisplayName(chat);
  const formatMessage = (message: ChatMessage) => chatService.formatMessage(message);
  const isOwnMessage = (message: ChatMessage): boolean => message.sender_id === currentUser.value?.id;

  // Conversations with the panel helper live in the top bar's drawer, not in
  // the widget: matched by the ids the drawer opened and, for older ones, by
  // the helper's name. The widget's list and its unread count both use this,
  // so the button never counts messages the list does not show (the helper
  // never marks its replies read, so its chats always carry unread ones).
  const { assistants } = useAssistants();
  const helperName = computed(() =>
    assistants.value.find(a => a.is_panel_helper && a.is_active)?.name ?? null,
  );
  const visibleChats = computed(() => chats.value.filter(chat =>
    !aiHelperChatIds.value.includes(chat.id)
    && !(chat.type === 'private' && helperName.value && chat.name === helperName.value),
  ));

  const unreadChats = computed(() => visibleChats.value.filter(chat => chat.unread_count > 0));
  const totalUnread = computed(() =>
    visibleChats.value.reduce((total, chat) => total + (chat.unread_count || 0), 0),
  );
  const formattedMessages = computed(() => messages.value.map(message => formatMessage(message)));
  const typingUserNames = computed(() => Array.from(typingUsers.value.values()));

  onUnmounted(() => {
    const { $echo } = useNuxtApp() as any;
    if ($echo && currentTypingChatId !== null) {
      $echo.leave(`chat.${currentTypingChatId}`);
    }
  });

  return {
    chats: readonly(chats) as ComputedRef<Chat[]>,
    currentChat: readonly(currentChat),
    messages: readonly(messages),
    loading: readonly(loading),
    error: readonly(error),
    pagination: readonly(pagination),
    typingUserNames,

    visibleChats,
    unreadChats,
    totalUnread,
    formattedMessages,
    currentUser,

    loadChats,
    startChatWithUser,
    loadChatMessages,
    sendMessage,
    sendMessageToUser,
    selectChat,
    getChatDisplayName,
    formatMessage,
    isOwnMessage,
    sendTypingIndicator,
    sendStopTypingIndicator,
    subscribeToPersonalChannel,
    testPusherConnection,
    resetChat,
    editMessage,
    deleteMessage,
    searchUsers,
    markCurrentChatAsRead,
    replyTo,
  };
};
