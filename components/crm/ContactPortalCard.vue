<script setup lang="ts">
import type { ContactPortal, PortalStatus } from '~/types/crm';
import { formatDate } from '~/utils/crm';

/**
 * The contact's Portal box (root docs/29 §5.4): where they stand with the
 * customer portal, and the two things an administrator can do about it —
 * invite them (again) and end their access. The help corpus names this box
 * "Portal" (backend resources/help/en/portal.md): keep the two in step.
 */
const props = defineProps<{
  contactId: string;
  email: string | null;
  portal: ContactPortal;
  canEdit: boolean;
}>();

const emit = defineEmits<{ changed: [portal: ContactPortal] }>();

const { t, locale } = useI18n();
const notification = useNotification();
const { busy, error, invite, end } = useContactPortal();

const COLOURS: Record<PortalStatus, string | undefined> = {
  none: undefined,
  invited: 'info',
  linked: 'primary',
  client: 'success',
  ended: 'warning',
};

const status = computed(() => props.portal.status);

/** Only while the person has no access yet, as the server documents it. */
const pending = computed(() => props.portal.pending_match && ['none', 'invited', 'linked'].includes(status.value));

/** Someone with a platform account needs no invitation (the server answers 409). */
const canInvite = computed(() => props.canEdit && (status.value === 'none' || status.value === 'invited'));
const canEnd = computed(() => props.canEdit && status.value === 'client');

const confirming = ref<'reinvite' | 'end' | null>(null);

const doInvite = async () => {
  const portal = await invite(props.contactId);
  confirming.value = null;
  if (!portal) return;
  notification.success(t('crm.portal.invited'));
  emit('changed', portal);
};

const doEnd = async () => {
  const portal = await end(props.contactId);
  confirming.value = null;
  if (!portal) return;
  notification.success(t('crm.portal.ended'));
  emit('changed', portal);
};

/** A first invitation goes at once; a new one replaces what they were sent, so it asks. */
const onInvite = () => {
  if (status.value === 'invited') confirming.value = 'reinvite';
  else doInvite();
};
</script>

<template>
  <v-card elevation="0" border class="mb-4" data-testid="contact-portal" :data-state="status">
    <v-card-title class="d-flex align-center text-subtitle-1">
      {{ t('crm.portal.title') }}
      <v-spacer />
      <v-chip size="small" variant="tonal" :color="COLOURS[status]" data-testid="portal-status" :data-state="status">
        {{ t(`crm.portal.statuses.${status}`) }}
      </v-chip>
    </v-card-title>
    <v-card-text>
      <p class="text-body-2 mb-2">{{ t(`crm.portal.explain.${status}`) }}</p>

      <v-list density="compact" class="py-0">
        <v-list-item v-if="portal.invited_at" prepend-icon="mdi-email-fast-outline" :title="formatDate(portal.invited_at, locale)" :subtitle="t('crm.portal.invitedAt')" />
        <v-list-item v-if="portal.linked" prepend-icon="mdi-account-check-outline" :title="t('crm.portal.linked')" />
        <v-list-item v-if="portal.ended_at" prepend-icon="mdi-account-off-outline" :title="formatDate(portal.ended_at, locale)" :subtitle="t('crm.portal.endedAt')" />
      </v-list>

      <v-alert v-if="pending" :type="email ? 'info' : 'warning'" variant="tonal" density="compact" class="mt-2" data-testid="portal-pending">
        {{ email ? t('crm.portal.pendingWaiting') : t('crm.portal.pendingNoEmail') }}
      </v-alert>

      <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-2" closable data-testid="portal-error" @click:close="error = null">
        {{ error }}
      </v-alert>
    </v-card-text>
    <v-card-actions v-if="canInvite || canEnd">
      <v-spacer />
      <v-btn v-if="canEnd" color="error" variant="text" prepend-icon="mdi-account-off-outline" :loading="busy" data-testid="portal-end" @click="confirming = 'end'">
        {{ t('crm.portal.end') }}
      </v-btn>
      <v-btn v-if="canInvite" color="primary" variant="tonal" prepend-icon="mdi-email-send-outline" :loading="busy" data-testid="portal-invite" @click="onInvite">
        {{ status === 'invited' ? t('crm.portal.reinvite') : t('crm.portal.invite') }}
      </v-btn>
    </v-card-actions>

    <v-dialog :model-value="confirming !== null" max-width="460" @update:model-value="(open: boolean) => { if (!open) confirming = null; }">
      <v-card data-testid="portal-confirm">
        <v-card-title>{{ confirming === 'end' ? t('crm.portal.endTitle') : t('crm.portal.reinviteTitle') }}</v-card-title>
        <v-card-text>{{ confirming === 'end' ? t('crm.portal.endBody') : t('crm.portal.reinviteBody', { email: email ?? '' }) }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirming = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn
            :color="confirming === 'end' ? 'error' : 'primary'"
            variant="flat"
            :loading="busy"
            data-testid="portal-confirm-ok"
            @click="confirming === 'end' ? doEnd() : doInvite()"
          >{{ confirming === 'end' ? t('crm.portal.end') : t('crm.portal.reinvite') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>
