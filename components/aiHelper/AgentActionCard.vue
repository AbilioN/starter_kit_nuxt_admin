<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { AgentActionRepository } from '~/infrastructure/repositories/AgentActionRepository';
import type { AgentAction } from '~/types/agent-actions';

/**
 * What the AI proposed, and the only place it can become real.
 *
 * The card reads its own state from the server rather than from the message
 * that carried it, so a card confirmed in another tab, or one that expired,
 * says so. A secret (a new admin's password) is typed here and sent with the
 * confirmation only; the AI never sees it.
 *
 * A change or a delete cannot be undone, so its card says that in red and the
 * button stays disabled until the person ticks that they understand. The
 * server refuses such a confirmation without that tick, so this checkbox is
 * how the card asks, not what enforces it.
 */
const props = defineProps<{ actionId: string }>();
const emit = defineEmits<{ decided: [action: AgentAction] }>();

const { t } = useI18n();
const repository = new AgentActionRepository();

const action = ref<AgentAction | null>(null);
const loadError = ref<string | null>(null);
const busy = ref<'confirm' | 'cancel' | 'preview' | null>(null);
const actionError = ref<string | null>(null);
const secrets = ref<Record<string, string>>({});
const reveal = ref(false);
const previewUrl = ref<string | null>(null);
const previewOpen = ref(false);
const acknowledged = ref(false);

const icon = computed(() => ({
  create_admin: 'mdi-account-plus-outline',
  create_role: 'mdi-shield-account-outline',
  create_appointment: 'mdi-calendar-plus',
  create_pdf_template: 'mdi-file-pdf-box',
  update_admin: 'mdi-account-edit-outline',
  delete_admin: 'mdi-account-remove-outline',
  update_role: 'mdi-shield-edit-outline',
  delete_role: 'mdi-shield-remove-outline',
  update_appointment: 'mdi-calendar-edit',
  delete_appointment: 'mdi-calendar-remove',
  update_pdf_template: 'mdi-file-document-edit-outline',
  delete_pdf_template: 'mdi-file-remove-outline',
} as Record<string, string>)[action.value?.tool ?? ''] ?? 'mdi-flash-outline');

const statusColor = computed(() => ({
  pending: 'primary', confirmed: 'success', cancelled: 'grey', failed: 'error', expired: 'grey',
} as Record<string, string>)[action.value?.status ?? 'pending']);

const missingSecret = computed(() =>
  (action.value?.secret_fields ?? []).some(field => !(secrets.value[field.key] ?? '').trim()),
);

const irreversible = computed(() => !!action.value?.irreversible);
const confirmLabel = computed(() => {
  if (action.value?.effect === 'delete') return t('aiHelper.card.delete');
  if (action.value?.effect === 'update') return t('aiHelper.card.apply');
  return t('aiHelper.card.confirm');
});
const confirmColor = computed(() => (irreversible.value ? 'error' : 'primary'));

const load = async () => {
  try {
    action.value = await repository.get(props.actionId);
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : String(e);
  }
};

const decide = async (kind: 'confirm' | 'cancel') => {
  if (!action.value) return;
  busy.value = kind;
  actionError.value = null;
  try {
    action.value = kind === 'confirm'
      ? await repository.confirm(action.value.id, secrets.value, acknowledged.value)
      : await repository.cancel(action.value.id);
    secrets.value = {};
    emit('decided', action.value);
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : String(e);
    // A 409/410 means it changed under us: show what it is now.
    await load();
  } finally {
    busy.value = null;
  }
};

const openPreview = async () => {
  if (!action.value) return;
  busy.value = 'preview';
  actionError.value = null;
  try {
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = URL.createObjectURL(await repository.preview(action.value.id));
    previewOpen.value = true;
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : String(e);
  } finally {
    busy.value = null;
  }
};

onMounted(load);
onBeforeUnmount(() => {
  if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
});
</script>

<template>
  <v-card variant="outlined" class="agent-action-card mt-2" :class="`status-${action?.status ?? 'loading'}`">
    <v-card-text v-if="!action && !loadError" class="py-3">
      <v-progress-linear indeterminate color="primary" />
    </v-card-text>

    <v-card-text v-else-if="loadError" class="py-3 text-error text-body-2">
      {{ t('aiHelper.card.loadFailed') }}
    </v-card-text>

    <template v-else-if="action">
      <div class="d-flex align-center pa-3 pb-1 ga-2">
        <v-icon :icon="icon" size="20" color="primary" />
        <span class="text-subtitle-2 font-weight-bold">{{ t(`aiHelper.card.tools.${action.tool}`, action.tool) }}</span>
        <v-spacer />
        <v-chip size="x-small" :color="statusColor" variant="tonal">{{ t(`aiHelper.card.status.${action.status}`) }}</v-chip>
      </div>

      <v-card-text class="pt-1 pb-2">
        <div v-for="line in action.summary" :key="line.label" class="summary-line text-body-2">
          <span class="text-medium-emphasis">{{ line.label }}:</span>
          <span class="ml-1">{{ line.value }}</span>
        </div>

        <template v-if="action.status === 'pending'">
          <v-text-field
            v-for="field in action.secret_fields"
            :key="field.key"
            v-model="secrets[field.key]"
            :label="t(`aiHelper.card.secrets.${field.key}`, field.key)"
            :type="field.kind === 'password' && !reveal ? 'password' : 'text'"
            :append-inner-icon="field.kind === 'password' ? (reveal ? 'mdi-eye-off' : 'mdi-eye') : undefined"
            :hint="t('aiHelper.card.secretHint')"
            persistent-hint
            autocomplete="new-password"
            density="compact"
            variant="outlined"
            class="mt-3"
            @click:append-inner="reveal = !reveal"
          />
        </template>

        <template v-if="action.status === 'pending' && irreversible">
          <v-alert type="error" variant="tonal" density="compact" icon="mdi-alert-octagon-outline" class="mt-3 irreversible-warning">
            {{ t(action.effect === 'delete' ? 'aiHelper.card.irreversibleDelete' : 'aiHelper.card.irreversibleUpdate') }}
          </v-alert>
          <v-checkbox
            v-model="acknowledged"
            :label="t('aiHelper.card.acknowledge')"
            color="error"
            density="compact"
            hide-details
            class="mt-1 acknowledge"
          />
        </template>

        <v-alert v-if="action.status === 'failed' && action.error" type="error" variant="tonal" density="compact" class="mt-2">
          <div class="first-cap">{{ action.error }}</div>
        </v-alert>
        <v-alert v-if="actionError" type="error" variant="tonal" density="compact" class="mt-2">
          {{ actionError }}
        </v-alert>
      </v-card-text>

      <v-card-actions v-if="action.status === 'pending' || action.has_preview || (action.status === 'confirmed' && action.result?.link)" class="px-3 pt-0 pb-3 flex-wrap ga-1">
        <v-btn
          v-if="action.has_preview"
          size="small"
          variant="text"
          prepend-icon="mdi-eye-outline"
          :loading="busy === 'preview'"
          @click="openPreview"
        >{{ t('aiHelper.card.preview') }}</v-btn>
        <v-btn
          v-if="action.status === 'confirmed' && action.result?.link"
          size="small"
          variant="text"
          append-icon="mdi-arrow-right"
          :to="action.result.link"
        >{{ t('aiHelper.card.open') }}</v-btn>
        <v-spacer />
        <template v-if="action.status === 'pending'">
          <v-btn size="small" variant="text" :disabled="!!busy" :loading="busy === 'cancel'" @click="decide('cancel')">
            {{ t('aiHelper.card.cancel') }}
          </v-btn>
          <v-btn
            size="small"
            :color="confirmColor"
            variant="flat"
            class="confirm-button"
            :disabled="!!busy || missingSecret || (irreversible && !acknowledged)"
            :loading="busy === 'confirm'"
            @click="decide('confirm')"
          >{{ confirmLabel }}</v-btn>
        </template>
      </v-card-actions>
    </template>

    <v-dialog v-model="previewOpen" max-width="900">
      <v-card>
        <v-card-title class="d-flex align-center">
          {{ t('aiHelper.card.previewTitle') }}
          <v-spacer />
          <v-btn icon="mdi-close" variant="text" size="small" @click="previewOpen = false" />
        </v-card-title>
        <iframe v-if="previewUrl" :src="previewUrl" class="preview-frame" title="PDF preview" />
      </v-card>
    </v-dialog>
  </v-card>
</template>

<style scoped>
.agent-action-card { border-color: rgba(var(--v-theme-primary), 0.35); }
.agent-action-card.status-confirmed { border-color: rgba(var(--v-theme-success), 0.5); }
.agent-action-card.status-failed { border-color: rgba(var(--v-theme-error), 0.5); }
.agent-action-card.status-cancelled,
.agent-action-card.status-expired { opacity: 0.75; }
.summary-line { line-height: 1.5; word-break: break-word; }
.preview-frame { width: 100%; height: 75vh; border: 0; }
.first-cap::first-letter { text-transform: uppercase; }
</style>
