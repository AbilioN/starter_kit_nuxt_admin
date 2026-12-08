// Tipos para o sistema de chat
export interface ChatMessage {
  id: string;
  chat_id: string;
  content: string | null;
  sender_id: string;
  sender_type: 'user' | 'admin' | 'assistant';
  message_type: 'text' | 'image' | 'file' | 'audio' | 'video';
  metadata: any | null;
  is_read: boolean;
  read_at: string | null;
  edited_at: string | null;
  reply_to_id: string | null;
  reply: { id: string; content: string | null; sender_id: string } | null;
  created_at: string;
  updated_at: string | null;
}

export interface Assistant {
  id: string;
  name: string;
  description: string | null;
  avatar: string | null;
  is_active: boolean;
  /** Opened from the top bar's AI helper button instead of the chat widget. */
  is_panel_helper?: boolean;
}

export interface AssistantsResponse {
  success: boolean;
  data: Assistant[];
  /** Whether this workspace has `features.ai_agent` on, readable without setting-read. */
  ai_agent_enabled?: boolean;
}

export interface UserSearchResult {
  id: string;
  name: string;
  email: string;
  last_seen_at: string | null;
}

export interface ChatUser {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  is_online: boolean;
  last_seen?: string;
}

export interface Chat {
  id: string;
  type: 'private' | 'group';
  name: string | null;
  description: string | null;
  last_message?: ChatMessage;
  unread_count: number;
  participants_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface ChatChannel {
  id: string;
  name: string | null;
  type: 'public' | 'private' | 'direct';
  participants: ChatUser[];
  last_message?: ChatMessage;
  unread_count: number;
}

export interface ChatEvent {
  message: ChatMessage;
  channel_id: string;
  user: ChatUser;
}

export interface TypingEvent {
  user_id: string;
  user_name: string;
  channel_id: string;
  is_typing: boolean;
}

// Tipos para respostas da API
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export interface ChatResponse extends Chat {
  participants_count: number;
  created_at: string;
  updated_at: string;
  created_by: string;
  created_by_type: 'user' | 'admin';
}

// Wrapper da API para criação de chat
export interface ChatCreateResponse {
  success: boolean;
  data: ChatResponse;
}

// Wrapper da API para envio de mensagem
export interface MessageSendResponse {
  success: boolean;
  data: MessageResponse;
}

// Wrapper da API para envio de mensagem para usuário
export interface ChatMessageSendResponse {
  success: boolean;
  data: ChatMessageResponse;
}

// Wrapper da API para buscar mensagens
export interface MessagesFetchResponse {
  success: boolean;
  data: MessagesResponse;
}

// Wrapper da API para buscar chats
export interface ChatsFetchResponse {
  success: boolean;
  data: ChatsResponse;
}

export interface MessageResponse extends ChatMessage {}

export interface ChatMessageResponse {
  chat: ChatResponse;
  message: MessageResponse;
}

export interface ChatsResponse {
  chats: Chat[];
  pagination: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
    from: number;
    to: number;
  };
}

export interface MessagesResponse {
  messages: ChatMessage[];
  from_cache: boolean;
  pagination: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
    from: number;
    to: number;
  };
} 