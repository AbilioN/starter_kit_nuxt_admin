/**
 * Where the suite points, and who it logs in as.
 *
 * scripts/e2e.sh sets the URLs. The owner is created by the backend's
 * `php artisan e2e:reset-tenant` (ResetE2eTenantCommand): keep the two in
 * step.
 */
export const TENANT = process.env.E2E_TENANT ?? 'e2e';

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8006/api/admin';

export const OWNER = { email: 'owner@e2e.test', password: 'password123' };

/** The panel resolves the tenant from ?tenant= on plain localhost. */
export const withTenant = (path: string): string =>
  `${path}${path.includes('?') ? '&' : '?'}tenant=${encodeURIComponent(TENANT)}`;

/** A suffix that keeps names unique within one run, for readable failures. */
export const unique = (): string => Date.now().toString(36);
