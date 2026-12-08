import type { Assistant } from '~/types/chat';
import { AssistantService } from '~/services/AssistantService';

export const useAssistants = () => {
  // Constructed here, not at module scope — AssistantService's ApiClient
  // calls getApiConfig() -> useRuntimeConfig(), which needs a live Nuxt context.
  const assistantService = new AssistantService();

  const assistants = useState<Assistant[]>('assistants', () => []);
  // From the same response, so an admin without setting-read still knows
  // whether an agent will answer at all.
  const aiAgentEnabled = useState<boolean>('assistants_ai_enabled', () => false);
  const loading = ref(false);
  const loaded = ref(false);

  const loadAssistants = async (): Promise<void> => {
    if (loaded.value || loading.value) return;
    loading.value = true;
    try {
      const result = await assistantService.getAssistants();
      assistants.value = result.assistants;
      aiAgentEnabled.value = result.aiAgentEnabled;
      loaded.value = true;
    } catch {
      // Non-critical — the "AI Agents" section just stays empty/hidden,
      // same "never block the app on a progressive-enhancement fetch"
      // philosophy as useTenantTheme.ts.
    } finally {
      loading.value = false;
    }
  };

  return {
    assistants: readonly(assistants),
    aiAgentEnabled: readonly(aiAgentEnabled),
    // The panel helper is opened from the top bar, not offered as a chat agent.
    chatAgents: computed(() => assistants.value.filter(a => !a.is_panel_helper)),
    loading: readonly(loading),
    loadAssistants,
  };
};
