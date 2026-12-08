import type { Admin, LoginResponse } from '~/types/api';
import { AuthService } from '~/services/AuthService';
import { tenantLoginPath } from '~/utils/tenant';

export const useAuth = () => {
  // Estado reativo do usuário
  const user = useState<Admin | null>('user', () => null)
  const isAuthenticated = computed(() => !!user.value)
  
  // Instância do serviço de autenticação
  const authService = new AuthService();
  
  // Composable de permissões
  const { setRoles, setPermissions, clearPermissions, loadPermissionsFromStorage } = usePermissions();
  
  // Notificações
  const notification = useNotification();

  // Função de login
  const login = async (email: string, password: string) => {
    try {
      const result = await authService.login(email, password);
      
      if (result.success && result.data) {
        const loginData = result.data as LoginResponse;
        
        // Definir dados do usuário
        user.value = loginData.admin;
        
        // Definir roles, permissões e status de super admin
        if (loginData.roles) {
          // Nova estrutura com roles
          setRoles(loginData.roles, loginData.admin.is_super_admin);
        } else {
          // Fallback para estrutura antiga (se ainda existir)
          setPermissions([], loginData.admin.is_super_admin);
        }
        
        // Salvar dados do usuário no localStorage
        if (process.client) {
          localStorage.setItem('user', JSON.stringify(loginData.admin));
          localStorage.setItem('auth_token', loginData.token);

          // Update Echo auth header so private channel subscriptions work immediately
          try {
            const nuxtApp = useNuxtApp() as any;
            if (nuxtApp.$echo) {
              nuxtApp.$echo.connector.pusher.config.auth.headers['Authorization'] = `Bearer ${loginData.token}`;
            }
          } catch {
            // Echo may not be available in all environments
          }
        }

        return { success: true };
      } else {
        // Retornar a mensagem de erro específica da API
        return { 
          success: false, 
          error: result.error || 'Invalid credentials' 
        };
      }
    } catch (error) {
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Login failed' 
      };
    }
  }

  // Função de logout
  const logout = async () => {
    try {
      await authService.logout();
      notification.info('Logged out successfully');
    } finally {
      user.value = null;
      
      // Limpar permissões
      clearPermissions();
      
      if (process.client) {
        localStorage.removeItem('user');
        localStorage.removeItem('auth_token');
      }
      navigateTo(tenantLoginPath());
    }
  }

  // Função para verificar se o usuário está logado (usado no middleware)
  const checkAuth = async () => {
    if (process.client && !user.value) {
      // Carregar permissões do localStorage
      loadPermissionsFromStorage();
      
      // Tentar recuperar usuário do localStorage
      const savedUser = localStorage.getItem('user');
      if (savedUser) {
        user.value = JSON.parse(savedUser);
      }
      
      // Se não há usuário salvo mas há token, tentar buscar dados do usuário
      if (!user.value && authService.isAuthenticated()) {
        const currentUser = await authService.getCurrentUser();
        if (currentUser) {
          user.value = currentUser;
          localStorage.setItem('user', JSON.stringify(currentUser));
        }
      }
    }
    return isAuthenticated.value;
  }

  /**
   * Único ponto de mutação suportado do admin em sessão.
   *
   * `user` é exposto como `readonly()`, então quem está de fora (useProfile) não
   * consegue atribuir-lhe diretamente. Antes disto o useProfile escrevia só no
   * localStorage depois de renomear, e o `useState('user')` ficava desatualizado
   * — a topbar só mostrava o nome novo depois de um reload. Escrever nos dois
   * aqui faz a topbar (e qualquer outro consumidor) atualizar na hora.
   */
  const updateUser = (patch: Partial<Admin>) => {
    if (!user.value) return;
    user.value = { ...user.value, ...patch };
    if (process.client) {
      localStorage.setItem('user', JSON.stringify(user.value));
    }
  };

  // NOTE: `checkAuth()` deliberately is NOT called here.
  //
  // Calling it as a side effect of merely *using* the composable made every
  // `useAuth()` call mutate reactive state. `ChatService.getChatDisplayName()`
  // and `formatMessage()` both call `useAuth()`, and both run inside render /
  // computed evaluation (once per chat and once per message), so opening the
  // chat re-entered `checkAuth()` during rendering — a reactive effect writing
  // to its own dependency, which Vue aborts with "Maximum recursive updates
  // exceeded" after 100 passes, throwing away the render.
  //
  // `middleware/auth.ts` already awaits `checkAuth()` on every route change,
  // which is the correct place for it.

  return {
    user: readonly(user),
    isAuthenticated,
    login,
    logout,
    checkAuth,
    updateUser
  }
} 