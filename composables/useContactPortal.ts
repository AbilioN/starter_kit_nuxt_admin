import { CrmService } from '~/services/CrmService';
import type { ContactPortal } from '~/types/crm';
import { crmErrorMessage } from '~/utils/crm';

/**
 * Inviting a contact to the customer portal and ending their access (root
 * docs/29 §5.4). Each call answers with the contact's new portal status, or
 * null when the server refused, with the reason in `error`: no e-mail to
 * invite (422), an account already on the platform, or not a client (409).
 */
export const useContactPortal = () => {
  const service = new CrmService();

  const busy = ref(false);
  const error = ref<string | null>(null);

  const run = async (call: () => Promise<ContactPortal>): Promise<ContactPortal | null> => {
    busy.value = true;
    error.value = null;

    try {
      return await call();
    } catch (e) {
      error.value = crmErrorMessage(e);
      return null;
    } finally {
      busy.value = false;
    }
  };

  return {
    busy,
    error,
    invite: (contactId: string) => run(() => service.inviteToPortal(contactId)),
    end: (contactId: string) => run(() => service.endPortalAccess(contactId)),
  };
};
