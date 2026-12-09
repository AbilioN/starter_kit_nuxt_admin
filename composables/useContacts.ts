import { CrmService } from '~/services/CrmService';
import { crmErrorMessage } from '~/utils/crm';
import type { ContactDraft, ContactListQuery, ContactRow, CrmPagination } from '~/types/crm';
import type { CustomFieldDescriptor } from '~/types/custom-fields';

/**
 * The contact list. Every filter is applied by the SERVER, over every
 * contact, with the row rule: a colleague's contact is listed masked and is
 * never matched by a search.
 */
export const useContacts = () => {
  const service = new CrmService();

  const rows = ref<ContactRow[]>([]);
  const pagination = ref<CrmPagination | null>(null);
  const customFields = ref<CustomFieldDescriptor[]>([]);
  const loading = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);

  const query = ref<ContactListQuery>({
    page: 1,
    per_page: 25,
    q: '',
    sort: 'created_at',
    direction: 'desc',
    assigned: '',
    source: '',
    is_client: '',
  });

  const load = async (): Promise<void> => {
    loading.value = true;
    error.value = null;

    try {
      const result = await service.listContacts(query.value);
      rows.value = result.rows;
      pagination.value = result.pagination;
      customFields.value = result.customFields;
    } catch (e) {
      error.value = crmErrorMessage(e);
    } finally {
      loading.value = false;
    }
  };

  /** Any change but the page itself starts again from page one. */
  const setQuery = async (patch: Partial<ContactListQuery>): Promise<void> => {
    query.value = { ...query.value, ...patch, page: patch.page ?? 1 };
    await load();
  };

  /** @returns the new contact, or null when it was refused (the error says why). */
  const create = async (draft: ContactDraft): Promise<ContactRow | null> => {
    saving.value = true;
    error.value = null;

    try {
      const contact = await service.createContact(draft);
      await load();
      return contact;
    } catch (e) {
      error.value = crmErrorMessage(e);
      return null;
    } finally {
      saving.value = false;
    }
  };

  return { rows, pagination, customFields, loading, saving, error, query, load, setQuery, create };
};
