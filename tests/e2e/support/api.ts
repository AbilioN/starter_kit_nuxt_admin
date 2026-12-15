import { request, type APIRequestContext } from '@playwright/test';
import { API_URL, OWNER, withTenant } from './env';

type Json = Record<string, any>;

/**
 * The backend API, for preparing data and for checking what the screen
 * cannot show (a record's key, who it is assigned to).
 *
 * Tests set up through here and assert through the browser: creating six
 * records by clicking through forms would make every test slow and test the
 * same form six times.
 */
export class Api {
  private constructor(private readonly context: APIRequestContext) {}

  static async as(email: string, password: string): Promise<Api> {
    const anonymous = await request.newContext();
    const response = await anonymous.post(`${API_URL}${withTenant('/login')}`, {
      data: { email, password },
      headers: { Accept: 'application/json' },
    });
    if (!response.ok()) {
      throw new Error(`login as ${email} -> ${response.status()}: ${await response.text()}`);
    }
    const { token } = await response.json();
    await anonymous.dispose();

    return new Api(await request.newContext({
      extraHTTPHeaders: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    }));
  }

  static owner(): Promise<Api> {
    return Api.as(OWNER.email, OWNER.password);
  }

  async dispose(): Promise<void> {
    await this.context.dispose();
  }

  async call(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, data?: Json): Promise<Json> {
    return this.fetchJson(`${API_URL}${withTenant(path)}`, method, path, data);
  }

  /**
   * A route outside `/api/admin`. The chat (`/api/chat/...`, `/api/chats`)
   * lives there because the users' app shares it.
   */
  async callShared(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, data?: Json): Promise<Json> {
    return this.fetchJson(`${API_URL.replace(/\/admin$/, '')}${withTenant(path)}`, method, path, data);
  }

  private async fetchJson(url: string, method: string, path: string, data?: Json): Promise<Json> {
    const response = await this.context.fetch(url, { method, data });
    if (!response.ok()) {
      throw new Error(`${method} ${path} -> ${response.status()}: ${await response.text()}`);
    }
    return response.json();
  }

  async permissionIds(slugs: string[]): Promise<string[]> {
    const all: Json[] = (await this.call('GET', '/permissions')).data;
    return slugs.map((slug) => {
      const permission = all.find((candidate) => candidate.slug === slug);
      if (!permission) throw new Error(`no permission "${slug}"`);
      return permission.id;
    });
  }

  async createRole(name: string, permissionSlugs: string[]): Promise<Json> {
    const permissions = await this.permissionIds(permissionSlugs);
    return (await this.call('POST', '/role/create', { name, description: `${name} (e2e)`, permissions })).data.role;
  }

  async createAdmin(name: string, email: string, password: string, roleId: string): Promise<Json> {
    return (await this.call('POST', '/admins', {
      name, email, password, password_confirmation: password, is_active: true, role_id: roleId,
    })).data;
  }

  async template(id: string): Promise<Json> {
    return (await this.call('GET', `/templates/${id}`)).data;
  }

  async templates(): Promise<Json[]> {
    return (await this.call('GET', '/templates?per_page=100')).data;
  }

  /** A fresh tenant's agenda has no types or statuses: make one of each. */
  async agendaVocabulary(): Promise<{ typeId: string; statusId: string }> {
    const vocabulary = (await this.call('GET', '/agenda/vocabulary')).data;
    const type = vocabulary.types[0] ?? (await this.call('POST', '/agenda/types', { label: 'Visit' })).data;
    const status = vocabulary.statuses[0] ?? (await this.call('POST', '/agenda/statuses', { label: 'Booked' })).data;
    return { typeId: type.id, statusId: status.id };
  }

  /** Books one hour, today at the given hour, so it shows in the current week. */
  async createAppointment(title: string, hour: number, assignedAdminId: string | null): Promise<void> {
    const { typeId, statusId } = await this.agendaVocabulary();
    const day = new Date().toISOString().slice(0, 10);
    const at = (h: number) => `${day} ${String(h).padStart(2, '0')}:00:00`;
    await this.call('POST', '/appointments', {
      appointment_type_id: typeId,
      appointment_status_id: statusId,
      title,
      starts_at: at(hour),
      ends_at: at(hour + 1),
      assigned_admin_id: assignedAdminId,
    });
  }
}
