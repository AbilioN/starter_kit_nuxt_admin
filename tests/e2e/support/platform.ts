import { MAILPIT_URL, PLATFORM_URL, TENANT } from './env';

/**
 * A person on the customer platform, for the specs that need one on the
 * other side of the CRM (root docs/29, docs/36): an account verified with
 * the code from Mailpit, an inquiry to the e2e business, and calls to the
 * CRM's portal API with the portal token the platform issues.
 *
 * Reached from Node, never from the page. The web portal's suite has the
 * fuller version (starter_kit_portal_web/tests/e2e/support).
 */
type Json = Record<string, any>;

export interface Person {
  name: string;
  email: string;
  accessToken: string;
}

export const reachable = async (url: string): Promise<boolean> => {
  try {
    return (await fetch(url, { signal: AbortSignal.timeout(3000) })).status < 500;
  } catch {
    return false;
  }
};

const send = async (url: string, method: string, body?: Json, token?: string, headers: Record<string, string> = {}): Promise<any> => {
  const response = await fetch(url, {
    method,
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${url} -> ${response.status}: ${text}`);
  return text ? JSON.parse(text) : null;
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Mailpit's ids for `address`, newest first. Codes are told apart by id, never by time (the clock here jumps back). */
const mailIds = async (address: string): Promise<string[]> => {
  const found = await send(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${address}"`)}&limit=50`, 'GET');
  return (found.messages ?? [])
    .filter((m: Json) => (m.To ?? []).some((to: Json) => String(to.Address).toLowerCase() === address.toLowerCase()))
    .map((m: Json) => m.ID as string);
};

const codeFor = async (address: string, before: Set<string>): Promise<string> => {
  for (let attempt = 0; attempt < 30; attempt++) {
    for (const id of (await mailIds(address)).filter(id => !before.has(id))) {
      const code = /^(\d{6})\s*$/m.exec((await send(`${MAILPIT_URL}/api/v1/message/${id}`, 'GET')).Text ?? '')?.[1];
      if (code) return code;
    }
    await sleep(1000);
  }
  throw new Error(`no verification code e-mailed to ${address}`);
};

export const registerVerified = async (name: string, email: string): Promise<Person> => {
  const before = new Set(await mailIds(email));
  await send(`${PLATFORM_URL}/v1/auth/register`, 'POST', { name, email, password: 'correct horse battery', locale: 'en' });
  const session = await send(`${PLATFORM_URL}/v1/auth/verify`, 'POST', { email, code: await codeFor(email, before) });
  return { name, email, accessToken: session.access_token };
};

/** Waits for the CRM's profile webhook to reach the platform's directory. */
export const listed = async (): Promise<void> => {
  for (let attempt = 0; attempt < 60; attempt++) {
    if ((await fetch(`${PLATFORM_URL}/v1/directory/${TENANT}`)).ok) return;
    await sleep(1000);
  }
  throw new Error(`${TENANT} never appeared in the platform's directory`);
};

export const inquire = (person: Person, message: string): Promise<Json> =>
  send(`${PLATFORM_URL}/v1/directory/${TENANT}/inquiries`, 'POST', { message }, person.accessToken, { 'Idempotency-Key': `e2e-${Date.now()}-${Math.random()}` });

/** The person in the CRM's portal API, with a portal token from the platform. */
export class Portal {
  private constructor(private base: string, private tenant: string, private token: string) {}

  static async for(person: Person): Promise<Portal> {
    const issued = await send(`${PLATFORM_URL}/v1/businesses/${TENANT}/portal-token`, 'POST', undefined, person.accessToken);
    return new Portal(issued.api_base_url, issued.tenant, issued.token);
  }

  call(method: string, path: string, body?: Json): Promise<any> {
    const url = new URL(`${this.base}${path}`);
    if (!url.hostname.startsWith(`${this.tenant}.`)) url.searchParams.set('tenant', this.tenant);
    return send(url.toString(), method, body, this.token);
  }
}
