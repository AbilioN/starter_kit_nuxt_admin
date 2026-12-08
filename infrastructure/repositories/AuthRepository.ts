import type { IAuthRepository } from '~/types/domain';
import { listParams } from '~/infrastructure/http/listParams';
import type { 
  LoginRequest, 
  LoginResponse, 
  Admin, 
  UsersResponse, 
  ListQuery,
  AdminsResponse, 
  RolesResponse, 
  PermissionsResponse,
  CreateRoleRequest,
  UpdateRoleRequest,
  DeleteRoleRequest,
  UpdateRolePermissionsRequest,
  RoleResponse,
  CreateAdminRequest,
  UpdateAdminRequest,
  DeleteAdminRequest,
  AdminResponse,
  AdminsListResponse
} from '~/types/api';
import { ApiClient } from '../http/ApiClient';
import { API_CONFIG } from '~/config/api';

export class AuthRepository implements IAuthRepository {
  private apiClient: ApiClient;

  constructor() {
    this.apiClient = new ApiClient();
  }

  async login(email: string, password: string): Promise<LoginResponse> {
    const loginData: LoginRequest = {
      email,
      password,
    };

    // Deixar o erro ser propagado para o serviço tratar
    // skipAuth: nunca enviar um Bearer token de uma sessão anterior (de outro
    // tenant, por ex.) junto com uma tentativa de login nova.
    const response = await this.apiClient.post<LoginResponse>(API_CONFIG.ENDPOINTS.LOGIN, loginData, { skipAuth: true });
    return response;
  }

  async logout(): Promise<void> {
    try {
      await this.apiClient.post(API_CONFIG.ENDPOINTS.LOGOUT);
    } catch (error) {
      console.error('Logout failed:', error);
      // Não lançar erro no logout, pois queremos limpar o estado local mesmo se a API falhar
    }
  }

  async getCurrentUser(): Promise<Admin | null> {
    try {
      // GET /api/admin/me answers with the standard envelope, `{ success, data }`
      // — not `{ admin }`, which is only the login response's shape. Reading the
      // wrong key made this return undefined every time, silently: it is only
      // reached when a token exists without a cached `user` (session recovery,
      // and the GodAdmin support-session handover), so an ordinary login never
      // exercised it. `admin` is still accepted in case an older deployment
      // answers that way.
      const response = await this.apiClient.get<{ data?: Admin; admin?: Admin }>(API_CONFIG.ENDPOINTS.ME);
      return response.data ?? response.admin ?? null;
    } catch (error) {
      console.error('Get current user failed:', error);
      return null;
    }
  }

  async getUsers(page: number = 1, perPage: number = 15, query: ListQuery = {}): Promise<UsersResponse> {
    try {
      const response = await this.apiClient.get<UsersResponse>(`/users?${listParams(page, perPage, query)}`);
      return response;
    } catch (error) {
      console.error('Get users failed:', error);
      throw new Error('Failed to fetch users');
    }
  }

  async getRoles(): Promise<RolesResponse> {
    try {
      const response = await this.apiClient.get<RolesResponse>('/roles');
      return response;
    } catch (error) {
      console.error('Get roles failed:', error);
      throw new Error('Failed to fetch roles');
    }
  }

  async getPermissions(): Promise<PermissionsResponse> {
    try {
      const response = await this.apiClient.get<PermissionsResponse>('/permissions');
      return response;
    } catch (error) {
      console.error('Get permissions failed:', error);
      throw new Error('Failed to fetch permissions');
    }
  }

  async createRole(data: CreateRoleRequest): Promise<RoleResponse> {
    try {
      const response = await this.apiClient.post<RoleResponse>('/role/create', data);
      return response;
    } catch (error) {
      console.error('Create role failed:', error);
      throw new Error('Failed to create role');
    }
  }

  async updateRole(data: UpdateRoleRequest): Promise<RoleResponse> {
    try {
      const response = await this.apiClient.put<RoleResponse>('/role/update', data);
      return response;
    } catch (error) {
      console.error('Update role failed:', error);
      // Keep the server's message: a refusal (the super-admin role) says why.
      throw error instanceof Error ? error : new Error('Failed to update role');
    }
  }

  async deleteRole(data: DeleteRoleRequest): Promise<{ success: boolean }> {
    try {
      const response = await this.apiClient.post<{ success: boolean }>('/role/delete', data);
      return response;
    } catch (error) {
      console.error('Delete role failed:', error);
      throw error instanceof Error ? error : new Error('Failed to delete role');
    }
  }

  async updateRolePermissions(data: UpdateRolePermissionsRequest): Promise<RoleResponse> {
    try {
      const response = await this.apiClient.post<RoleResponse>('/role/update-permissions', data);
      return response;
    } catch (error) {
      console.error('Update role permissions failed:', error);
      throw new Error('Failed to update role permissions');
    }
  }
} 