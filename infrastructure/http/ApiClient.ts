import type { IHttpClient, RequestConfig } from '~/types/domain';
import { getApiConfig } from '~/config/api';
import { appendTenantQueryParam, isTenantSuspendedError, redirectToSuspendedPage, tenantLoginPath } from '~/utils/tenant';

interface ApiErrorResponse {
  message: string;
  errors?: Record<string, string[]>;
  error?: string;
  /** The event endpoints' 409s name their reason here (`date_taken`, `seats_taken`, …). */
  code?: string;
  data?: unknown;
}

/**
 * An HTTP failure that keeps what the server actually said.
 *
 * The body is parsed here already — `errors` (Laravel's per-field 422 map) and
 * `error` (a machine code like `feature_disabled`) were both read and then
 * thrown away, so every caller got one flat sentence. A form whose entire
 * point is server-driven per-field validation could only show it above the
 * whole form.
 *
 * Strictly additive: `.message` is unchanged, so `catch (e) { e.message }`
 * everywhere else behaves exactly as before.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    /** Laravel's 422 map: field name -> messages. */
    public readonly errors: Record<string, string[]> = {},
    /** A machine-readable code, e.g. `feature_disabled`. */
    public readonly code: string | null = null,
    /** The body's `data`, when a refusal carries one — a plan save's 409 says who saved in between. */
    public readonly data: unknown = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The file name in a Content-Disposition header, RFC 5987 form first. */
function filenameFrom(header: string | null): string | null {
  if (!header) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded) {
    try { return decodeURIComponent(encoded[1]); } catch { /* fall through */ }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1] : null;
}

export class ApiClient implements IHttpClient {
  private baseURL: string;
  private defaultHeaders: Record<string, string>;
  private timeout: number;
  private tenantQueryParam: string | null;

  constructor(customBaseURL?: string) {
    const config = getApiConfig();
    this.baseURL = customBaseURL || config.baseURL;
    this.timeout = config.timeout;
    this.tenantQueryParam = config.tenantQueryParam;
    this.defaultHeaders = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    };
  }

  private getAuthToken(): string | null {
    if (process.client) {
      return localStorage.getItem('auth_token');
    }
    return null;
  }

  private async request<T>(
    method: string,
    url: string,
    data?: any,
    config?: RequestConfig
  ): Promise<T> {
    const fullURL = appendTenantQueryParam(`${this.baseURL}${url}`, this.tenantQueryParam);

    // Uploads chegam como FormData. Nesse caso o Content-Type TEM de ser omitido:
    // o browser precisa de o gerar sozinho para incluir o `boundary` do multipart.
    // Sem esta ramificação o corpo seria `JSON.stringify(formData)` === "{}".
    const isForm = typeof FormData !== 'undefined' && data instanceof FormData;

    const headers = {
      ...this.defaultHeaders,
      ...config?.headers,
    };
    if (isForm) {
      delete headers['Content-Type'];
    }

    // Adicionar token de autenticação se disponível — exceto quando skipAuth
    // pede explicitamente pra não carregar um token de sessão anterior
    // (ex: login, que nunca deve enviar um Bearer de um tenant diferente).
    const token = config?.skipAuth ? null : this.getAuthToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const requestConfig: RequestInit = {
      method,
      headers,
      body: data ? (isForm ? data : JSON.stringify(data)) : undefined,
    };

    try {
      // `config.timeout` já existia no tipo RequestConfig mas era ignorado. Faz
      // diferença nos uploads: 10s fixos abortam um ficheiro de 2 MB em ligação
      // lenta e reportam falha para um request que pode até ter tido sucesso.
      const timeoutMs = config?.timeout ?? this.timeout;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
      
      const response = await fetch(fullURL, {
        ...requestConfig,
        signal: controller.signal,
      });
      
      clearTimeout(timeoutId);
      
      const contentType = response.headers.get('content-type');
      const isJson = contentType && contentType.includes('application/json');
      
      if (!response.ok) {
        // A 401 means "your session is over" only when a session token was
        // sent. Without one (the login request itself) it is the answer to
        // this request: a wrong password. Treating that as a lost session
        // reloaded the login page and replaced "Invalid credentials" with
        // "Signed out: a request to POST .../login returned 401".
        if (response.status === 401 && token) {
          if (process.client) {
            // The redirect below is a hard reload, which wipes the console
            // before a plain console.error would be readable — stash it in
            // sessionStorage instead so the login page can surface it after.
            sessionStorage.setItem('last_401', JSON.stringify({
              method,
              url: fullURL,
              at: new Date().toISOString(),
            }));
            localStorage.removeItem('auth_token');
            localStorage.removeItem('user');
            window.location.href = tenantLoginPath();
          }
          throw new Error('Unauthenticated');
        }

        if (isJson) {
          const errorData = await response.json() as ApiErrorResponse;

          if (response.status === 403 && isTenantSuspendedError(errorData)) {
            if (process.client) {
              redirectToSuspendedPage();
            }
            throw new Error(errorData.message || 'Tenant suspended.');
          }

          throw new ApiError(
            errorData.message || `HTTP error! status: ${response.status}`,
            response.status,
            errorData.errors ?? {},
            errorData.error ?? errorData.code ?? null,
            errorData.data ?? null,
          );
        } else {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
      }

      if (config?.responseType === 'blob') {
        return { blob: await response.blob(), filename: filenameFrom(response.headers.get('content-disposition')) } as T;
      }

      if (isJson) {
        return await response.json();
      } else {
        return await response.text() as T;
      }
    } catch (error) {
      console.error('API request failed:', error);
      if (error instanceof Error && error.name === 'AbortError') {
        throw new Error('Request timeout');
      }
      throw error;
    }
  }

  async get<T>(url: string, config?: RequestConfig): Promise<T> {
    return this.request<T>('GET', url, undefined, config);
  }

  async post<T>(url: string, data?: any, config?: RequestConfig): Promise<T> {
    return this.request<T>('POST', url, data, config);
  }

  /**
   * POST multipart. Passa pelo mesmo `request()` que todo o resto, portanto
   * mantém o tratamento de 401 e de tenant suspenso — que os uploads feitos com
   * `fetch` cru nos repositórios (FileRepository, TemplateRepository,
   * TenantRepository) perdem.
   */
  async postForm<T>(url: string, formData: FormData, config?: RequestConfig): Promise<T> {
    return this.request<T>('POST', url, formData, config);
  }

  /**
   * GET a file. Same path as every other request (token, tenant, 401 and
   * suspended handling), but the body comes back as a Blob, with the name the
   * server gave it.
   */
  async getBlob(url: string, config?: RequestConfig): Promise<{ blob: Blob; filename: string | null }> {
    return this.request<{ blob: Blob; filename: string | null }>('GET', url, undefined, { ...config, responseType: 'blob' });
  }

  async put<T>(url: string, data?: any, config?: RequestConfig): Promise<T> {
    return this.request<T>('PUT', url, data, config);
  }

  async patch<T>(url: string, data?: any, config?: RequestConfig): Promise<T> {
    return this.request<T>('PATCH', url, data, config);
  }

  async delete<T>(url: string, config?: RequestConfig): Promise<T> {
    return this.request<T>('DELETE', url, undefined, config);
  }

  async deleteWithBody<T>(url: string, data?: any, config?: RequestConfig): Promise<T> {
    return this.request<T>('DELETE', url, data, config);
  }
} 