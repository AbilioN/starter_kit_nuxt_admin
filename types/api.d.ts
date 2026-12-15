// Tipos da API
export interface Permission {
  id: number;
  name: string;
  slug: string;
  description: string;
  is_active: boolean;
  resource: string;
  action: string;
  route: string | null;
}

export interface Admin {
  id: string;
  name: string;
  email: string;
  is_active: boolean;
  is_super_admin: boolean;
  is_tenant_owner: boolean;
  last_login_at: string | null;
  channel?: string;
  // URL pública servida pelo backend — um <img :src> simples funciona, sem auth.
  // Opcionais: sessões guardadas em localStorage ANTES destes campos existirem
  // são reidratadas tal e qual em checkAuth(), logo não os têm.
  avatar_url?: string | null;
  notification_email?: string | null;
}

export interface Role {
  id: number;
  name: string;
  slug: string;
  description: string;
  is_active: boolean;
  permissions: Permission[];
  created_at: string;
  updated_at: string;
}

export interface LoginResponse {
  admin: Admin;
  token: string;
  roles: Role[];
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ApiResponse<T> {
  data?: T;
  message?: string;
  success: boolean;
  error?: string;
}

// Tipos para Usuários
export interface User {
  id: number;
  name: string;
  email: string;
  email_verified_at: string | null;
  created_at: string;
  updated_at: string;
  /**
   * The tenant's own values for the `row.secondary` slot — "under the name,
   * in the user list". Compact, joined to `custom_fields` by `field`.
   */
  custom?: import('./custom-fields').CustomFieldValue[];
}

/**
 * What a list screen asks the server for beyond the page (CRM roadmap 2.3).
 * Applied by the query over every row — never by the panel over the one page
 * it has loaded, which is how a search used to answer "0 found" for someone
 * on page three.
 */
export interface ListQuery {
  search?: string;
  sort?: string;
  direction?: 'asc' | 'desc';
  /** Screen-specific narrowing: `verified` on users, `is_active` on admins… */
  [filter: string]: string | number | boolean | undefined | null;
}

export interface Pagination {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
  from: number;
  to: number;
}

export interface UsersResponse {
  users: User[];
  pagination: Pagination;
}

export interface AdminsResponse {
  admins: Admin[];
  pagination?: Pagination;
}

// A API de roles retorna um array direto, não um objeto com paginação
export type RolesResponse = Role[];

export interface PermissionsResponse {
  success: boolean;
  data: Permission[];
}

// Request types for Role CRUD
export interface CreateRoleRequest {
  name: string;
  description: string;
  permissions?: number[];
}

export interface UpdateRoleRequest {
  id: number;
  name: string;
  description: string;
}

export interface DeleteRoleRequest {
  id: number;
}

export interface UpdateRolePermissionsRequest {
  id: number;
  permissions: number[];
}

// Response types for Role CRUD
export interface RoleResponse {
  success: boolean;
  data: {
    role: Role;
  };
}

// Request types for Admin CRUD
export interface CreateAdminRequest {
  name: string;
  email: string;
  password: string;
  password_confirmation: string;
  is_active: boolean;
  role_id?: number;
}

export interface UpdateAdminRequest {
  id: number;
  name?: string;
  email?: string;
  is_active?: boolean;
}

export interface DeleteAdminRequest {
  id: number;
}

// Response types for Admin CRUD
export interface AdminResponse {
  success: boolean;
  data: Admin;
}

export interface AdminsListResponse {
  success: boolean;
  data: Admin[];
  pagination: Pagination;
}

// Tipos para Auditoria
export interface AuditLogUser {
  id: string;
  type: 'Admin' | 'User';
  name: string;
}

export interface AuditLogModel {
  type: string; // Ex: "App\\Models\\User"
  id: string | null;
}

export interface AuditLogChanges {
  old: Record<string, any> | null;
  new: Record<string, any> | null;
}

export interface AuditLogContext {
  ip: string | null;
  user_agent: string | null;
  url: string | null;
  method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | null;
}

export interface AuditLog {
  id: string;
  user: AuditLogUser;
  action: 'created' | 'updated' | 'deleted' | 'viewed' | 'login' | string;
  model: AuditLogModel;
  changes: AuditLogChanges;
  description: string | null;
  context: AuditLogContext;
  tags: string[] | null;
  metadata: Record<string, any> | null;
  created_at: string;
}

export interface AuditLogsResponse {
  success: boolean;
  data: AuditLog[];
  pagination: Pagination;
}

export interface AuditLogResponse {
  success: boolean;
  data: AuditLog;
}

// Tipos para Settings
export type SettingType = 'string' | 'boolean' | 'integer' | 'json';
export type SettingGroup = 'general' | 'features' | 'email' | 'storage' | string;

export interface Setting {
  key: string;
  value: string | boolean | number | null;
  group: SettingGroup;
  type: SettingType;
  label: string;
  description: string | null;
  is_public: boolean;
}

export interface SettingsResponse {
  success: boolean;
  data: Setting[];
}

export interface SettingResponse {
  success: boolean;
  data: Setting;
}

export type PublicSettings = Record<string, any>;

export interface PublicSettingsResponse {
  success: boolean;
  data: PublicSettings;
}

export interface UpdateSettingRequest {
  value: string | boolean | number | null;
}

export interface UpdateManySettingsRequest {
  settings: Array<{ key: string; value: string | boolean | number | null }>;
}

export interface AuditLogFilters {
  user_id?: number;
  user_type?: 'Admin' | 'User';
  model_type?: string;
  model_id?: number;
  action?: string;
  tags?: string; // Separado por vírgula
  date_from?: string; // YYYY-MM-DD
  date_to?: string; // YYYY-MM-DD
  per_page?: number;
  page?: number;
}

// Tipos para Multitenancy (branding + subscription)
export interface TenantTheme {
  name: string;
  primary_color: string | null;
  secondary_color: string | null;
  tertiary_color: string | null;
  logo_url: string | null;
  // Square 32/128/512 variants of the logo, keyed by size — pick per context
  // instead of scaling logo_url down. Empty for a tenant whose logo was
  // uploaded before icon generation existed, which is why logo_url stays the
  // fallback rather than being replaced.
  icon_urls: Partial<Record<'small' | 'medium' | 'large', string>>;
  // Resolved from the tenant's own broadcasting provider (or its plan's
  // default) — null means neither is set, so the frontend should fall back
  // to its own static/build-time Pusher config. Never a secret.
  pusher_key: string | null;
  pusher_cluster: string | null;
}

export interface TenantThemeResponse {
  success: boolean;
  data: TenantTheme;
}

export interface UpdateTenantBrandingRequest {
  theme_primary_color?: string;
  theme_secondary_color?: string;
  theme_tertiary_color?: string;
  logo?: File; // send the raw file — takes precedence over logo_path if both are set
  logo_path?: string; // only for reassigning an already-hosted path; normally send `logo` instead
}

export interface TenantBranding {
  theme_primary_color: string | null;
  theme_secondary_color: string | null;
  theme_tertiary_color: string | null;
  logo_path: string | null;
  logo_url: string | null;
  icon_urls: Partial<Record<'small' | 'medium' | 'large', string>>;
}

export interface UpdateTenantBrandingResponse {
  success: boolean;
  data: TenantBranding;
}

export interface UpdateSubscriptionPlanRequest {
  subscription_plan_id: string;
}

export interface UpdateSubscriptionPlanResponse {
  success: boolean;
}

// Tipos para o catálogo público de planos + self-service signup (landlord-level,
// sem tenant/auth) — ver /api/public/subscription-plans e /api/public/signup
export interface PublicSubscriptionPlan {
  id: string;
  name: string;
  slug: string;
  price_cents: number | null;
  features: Record<string, boolean>;
  tertiary_color: string | null;
  icon_small_url: string | null;
  icon_medium_url: string | null;
  icon_large_url: string | null;
}

export interface PublicSubscriptionPlansResponse {
  success: boolean;
  data: PublicSubscriptionPlan[];
}

export interface PublicSubscriptionPlanResponse {
  success: boolean;
  data: PublicSubscriptionPlan;
}

export interface PublicSignupRequest {
  name: string;
  subdomain: string;
  plan_id?: string;
  admin_email: string;
  admin_password: string;
  admin_password_confirmation: string;
  /** The new tenant's default language; its first pipeline is named in it. */
  locale?: string;
}

export interface PublicSignupResult {
  subdomain: string;
  redirect_url: string;
}

export interface PublicSignupResponse {
  success: boolean;
  data: PublicSignupResult;
  message?: string;
}

// Tipos para o módulo de Templates (email texto/HTML, SMS, PDF, AI-prompt),
// por tenant — ver docs do módulo em starter_kit_backend (TemplateController).
export type TemplateType = 'text_email' | 'sms' | 'html_email' | 'pdf' | 'ai_prompt';
export type TemplateBodyFormat = 'text' | 'html' | 'positions';

export interface TemplateOptions {
  sender?: string;
  locked?: boolean;
}

export interface Template {
  id: string;
  // Identifies a system email slot (e.g. 'welcome_email') — read-only,
  // never settable via create/update. Null for ordinary templates.
  key: string | null;
  // Which language THIS row is written in, and what ties it to the same
  // template in other languages. A monolingual tenant has one row per
  // template and never sees either.
  locale: string | null;
  translation_group_id: string | null;
  name: string;
  type: TemplateType;
  body_format: TemplateBodyFormat;
  body: string | null;
  subject: string | null;
  description: string | null;
  is_active: boolean;
  options: TemplateOptions | null;
  created_at: string;
  updated_at: string;
}

export interface TemplatesResponse {
  success: boolean;
  data: Template[];
  pagination: Pagination;
}

export interface TemplateResponse {
  success: boolean;
  data: Template;
}

export interface CreateTemplateRequest {
  name: string;
  type: TemplateType;
  body_format: TemplateBodyFormat;
  body?: string | null;
  subject?: string | null;
  description?: string | null;
  is_active?: boolean;
  options?: TemplateOptions;
  locale?: string;
  // Set when adding a language to an existing template — the new row joins
  // that group instead of starting one of its own.
  translation_group_id?: string;
}

export interface UpdateTemplateRequest {
  name?: string;
  body_format?: TemplateBodyFormat;
  body?: string | null;
  subject?: string | null;
  description?: string | null;
  is_active?: boolean;
  options?: TemplateOptions;
  locale?: string;
}

// What the editor may insert, grouped by where the value comes from.
export interface TemplateField {
  key: string;
  label: string;
  placeholder: string;
}

export interface TemplateFieldGroup {
  group: string;
  label: string;
  description: string;
  fields: TemplateField[];
}

export interface TemplateFieldCatalog {
  groups: TemplateFieldGroup[];
  locales: {
    // What the tenant OFFERS — the tabs to draw, empty ones included.
    enabled: string[];
    default: string;
  };
}

// What a body refers to and whether it exists. `unknown` is the one that
// matters: those placeholders render as an empty string with no error, so
// without this the author finds out from a customer.
export interface TemplateFindings {
  used: string[];
  unknown: string[];
  strict: string[];
  prompts: string[];
  missing_includes: string[];
}

// One positioned text stamp on a PDF-underlay template (spec §5) — mirrors
// App\Domain\ValueObjects\TemplateEntry on the backend 1:1. Coordinates are
// millimetres from the page's top-left corner everywhere in the pipeline.
export interface TemplateEntry {
  x: number;
  y: number;
  text: string;
  page: number;
  size?: number;
  color?: string;
  bold?: boolean;
  italic?: boolean;
  width?: number;
  space?: number;
  boxes?: number;
  format?: 'int' | 'floor' | 'ceil' | 'round';
  if?: string;
  slice?: string;
  month?: string;
  digits?: boolean;
  bg?: string;
  highlight?: boolean;
}

export interface TemplateBackgroundFile {
  id: string;
  original_name: string;
  size: number;
  sort: number | null;
}

export interface TemplateBackgroundFilesResponse {
  success: boolean;
  data: TemplateBackgroundFile[];
}

export interface TemplatePreviewResult {
  content_type: string;
  content: string;
  // Sent with the preview rather than behind a separate call: a preview
  // renders an unknown placeholder as empty, which looks exactly like a
  // field the record has no value for. These tell the two apart.
  findings?: TemplateFindings;
}

export interface TemplatePreviewResponse {
  success: boolean;
  data: TemplatePreviewResult;
}

// ── Perfil do admin autenticado (/api/admin/me) ─────────────────────────────

export interface AdminProfile {
  id: string;
  name: string;
  email: string;
  is_active: boolean;
  is_super_admin: boolean;
  is_tenant_owner: boolean;
  avatar_path: string | null;
  avatar_url: string | null;
  notification_email: string | null;
  last_login_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface AdminProfileResponse {
  success: boolean;
  data: AdminProfile;
}

export interface UpdateAdminProfileRequest {
  name?: string;
  // Só aceite pelo backend para tenant owners (403 caso contrário) — a UI
  // esconde o campo, mas a validação real está no servidor.
  notification_email?: string | null;
  /**
   * The admin's own reading language, written by the header switcher.
   *
   * Bounded by what the PRODUCT can render, not by the tenant's
   * `locales.enabled` — that says what the business publishes in, which is a
   * different question from what one person reads in.
   */
  locale?: string | null;
}

export interface ChangeAdminPasswordRequest {
  current_password: string;
  password: string;
  password_confirmation: string;
}

// ── Histórico de subscrição (tenant owner) ──────────────────────────────────

export interface SubscriptionHistoryEntry {
  id: string;
  amount_cents: number;
  status: string;
  /** signup | plan_change */
  trigger: string | null;
  plan_id: string | null;
  plan_slug: string | null;
  plan_name: string | null;
  created_at: string | null;
}

export interface SubscriptionCurrentPlan {
  id: string;
  name: string;
  slug: string;
  price_cents: number | null;
}

export interface SubscriptionHistoryResponse {
  success: boolean;
  data: SubscriptionHistoryEntry[];
  current_plan: SubscriptionCurrentPlan | null;
  pagination: Pagination;
}
