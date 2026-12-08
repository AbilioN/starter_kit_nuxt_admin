import type { ListQuery } from '~/types/api';

/**
 * `page`, `per_page` and a list screen's search, order and filters as one
 * query string (CRM roadmap 2.3).
 *
 * Empty values are left out rather than sent: an empty box means "do not
 * narrow by this", and sending `search=` would make the server decide what
 * that means on every request.
 */
export const listParams = (page: number, perPage: number, query: ListQuery = {}): string => {
  const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });

  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined) continue;

    const text = typeof value === 'boolean' ? (value ? '1' : '0') : String(value).trim();
    if (text !== '') params.set(key, text);
  }

  return params.toString();
};
