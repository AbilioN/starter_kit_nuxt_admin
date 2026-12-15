<script setup lang="ts">
import CustomFieldValue from '~/components/CustomFields/CustomFieldValue.vue';
import ActivityTimeline from '~/components/crm/ActivityTimeline.vue';
import ContactFormDialog from '~/components/crm/ContactFormDialog.vue';
import DealFormDialog from '~/components/crm/DealFormDialog.vue';
import ContactSeatPurchases from '~/components/events/ContactSeatPurchases.vue';
import ContactPortalCard from '~/components/crm/ContactPortalCard.vue';
import ConversationCard from '~/components/crm/ConversationCard.vue';
import { formatDate, formatDateTime, formatMoney } from '~/utils/crm';
import type { ContactDraft, ContactPortal, DealDraft } from '~/types/crm';

definePageMeta({ middleware: ['auth'] });

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const notification = useNotification();
const { hasPermission } = usePermissions();
const { detail, loading, saving, error, forbidden, load, update, remove, createDeal } = useContactRecord();
const lookups = useCrmLookups();

const id = computed(() => String(route.params.id));
const contact = computed(() => detail.value?.contact ?? null);

const canEdit = computed(() => hasPermission('contact-update'));
const canDelete = computed(() => hasPermission('contact-delete'));
const canCreateDeal = computed(() => hasPermission('deal-create'));

const timeline = ref<InstanceType<typeof ActivityTimeline> | null>(null);

/* ── edit / delete ───────────────────────────────────────────────────── */

const editing = ref(false);

const save = async (draft: ContactDraft) => {
  const ignored = await update(id.value, draft);
  if (ignored === null) return;
  editing.value = false;
  if (ignored.length) notification.warning(t('crm.common.someFieldsIgnored', { count: ignored.length }));
  else notification.success(t('crm.common.saved'));
};

const confirmingDelete = ref(false);

const doDelete = async () => {
  if (await remove(id.value)) {
    notification.success(t('crm.contacts.deleted'));
    router.push('/contacts');
  } else {
    confirmingDelete.value = false;
  }
};

/* ── deals ───────────────────────────────────────────────────────────── */

const dealDialog = ref(false);

const saveDeal = async (draft: DealDraft) => {
  if (await createDeal({ ...draft, contact_id: id.value })) {
    dealDialog.value = false;
    notification.success(t('crm.deals.created'));
    await load(id.value);
  }
};

/* ── the customer portal ─────────────────────────────────────────────── */

/** The new status at once, then the page again: the client and platform chips follow it. */
const onPortalChanged = (portal: ContactPortal) => {
  if (detail.value) detail.value.contact.portal = portal;
  load(id.value);
};

const otherValues = computed(() => (detail.value?.custom ?? [])
  .map(value => ({ value, descriptor: detail.value?.customFields.find(f => f.field === value.field) }))
  .filter(pair => !!pair.descriptor && pair.value.text));

onMounted(() => {
  load(id.value);
  lookups.load();
});
watch(id, (next) => load(next));
</script>

<template>
  <div class="pb-16">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" to="/contacts">{{ t('crm.contacts.title') }}</v-btn>

    <v-progress-linear v-if="loading && !detail" indeterminate />

    <v-alert v-if="forbidden" type="info" variant="tonal" icon="mdi-lock-outline">{{ t('crm.contacts.notYours') }}</v-alert>
    <v-alert v-else-if="error && !editing && !dealDialog" type="error" variant="tonal" class="mb-4" closable @click:close="error = null">{{ error }}</v-alert>

    <template v-if="contact && !forbidden">
      <div class="d-flex align-start justify-space-between flex-wrap ga-2 mb-4">
        <div>
          <h1 class="text-h4 font-weight-bold" data-testid="contact-title">{{ contact.name }}</h1>
          <div class="text-body-1 text-medium-emphasis">
            {{ contact.organization }}
            <v-chip v-if="contact.is_client" size="small" color="success" variant="tonal" class="ml-1">{{ t('crm.contacts.clientChip') }}</v-chip>
            <v-chip v-if="contact.platform_linked" size="small" variant="tonal" class="ml-1">{{ t('crm.contacts.platformChip') }}</v-chip>
          </div>
        </div>
        <div class="d-flex ga-2">
          <v-btn v-if="canEdit" variant="outlined" prepend-icon="mdi-pencil" data-testid="contact-edit" @click="editing = true">{{ t('common.actions.edit') }}</v-btn>
          <v-btn v-if="canDelete" variant="outlined" color="error" prepend-icon="mdi-delete-outline" @click="confirmingDelete = true">{{ t('common.actions.delete') }}</v-btn>
        </div>
      </div>

      <v-row>
        <v-col cols="12" md="5">
          <v-card elevation="0" border class="mb-4">
            <v-card-title class="text-subtitle-1">{{ t('crm.contacts.details') }}</v-card-title>
            <v-card-text>
              <v-list density="compact" class="py-0">
                <v-list-item v-if="contact.email" prepend-icon="mdi-email-outline" :title="contact.email" :href="`mailto:${contact.email}`" />
                <v-list-item v-if="contact.phone" prepend-icon="mdi-phone-outline" :title="contact.phone" :href="`tel:${contact.phone}`" />
                <v-list-item prepend-icon="mdi-account-tie-outline" :title="contact.assigned_to ?? t('crm.common.unassigned')" :subtitle="t('crm.common.assignedTo')" />
                <v-list-item prepend-icon="mdi-import" :title="t(`crm.contacts.sources.${contact.source}`)" :subtitle="t('crm.contacts.source')" />
                <v-list-item
                  prepend-icon="mdi-shield-check-outline"
                  :title="contact.consent_given_at ? t('crm.contacts.consentGiven', { date: formatDate(contact.consent_given_at, locale) }) : t('crm.contacts.noConsent')"
                  :subtitle="t('crm.contacts.consentLabel')"
                />
              </v-list>
              <div v-if="otherValues.length" class="d-flex flex-wrap mt-2">
                <CustomFieldValue v-for="pair in otherValues" :key="pair.value.field" :descriptor="pair.descriptor!" :value="pair.value" />
              </div>
            </v-card-text>
          </v-card>

          <!-- Same e-mail or phone: flagged, never merged (root docs/35 §1.3). -->
          <v-card v-if="contact.possible_duplicates?.length" elevation="0" border color="warning" variant="tonal" class="mb-4" data-testid="contact-duplicates">
            <v-card-title class="text-subtitle-1 d-flex align-center"><v-icon start size="small">mdi-account-multiple-outline</v-icon>{{ t('crm.contacts.duplicates.title') }}</v-card-title>
            <v-card-text>
              <p class="text-body-2 mb-2">{{ t('crm.contacts.duplicates.hint') }}</p>
              <v-list density="compact" bg-color="transparent" class="py-0">
                <v-list-item
                  v-for="other in contact.possible_duplicates"
                  :key="other.id"
                  :to="`/contacts/${other.id}`"
                  prepend-icon="mdi-account-outline"
                  :title="other.name"
                  :subtitle="`${t(`crm.contacts.duplicates.${other.matched_on}`)} · ${other.matched_on === 'email' ? other.email : other.phone}`"
                  :data-testid="`contact-duplicate-${other.matched_on}`"
                />
              </v-list>
            </v-card-text>
          </v-card>

          <ContactPortalCard
            v-if="contact.portal"
            :contact-id="contact.id"
            :email="contact.email"
            :portal="contact.portal"
            :can-edit="canEdit"
            @changed="onPortalChanged"
          />

          <v-card elevation="0" border class="mb-4" data-testid="contact-deals">
            <v-card-title class="d-flex align-center text-subtitle-1">
              {{ t('crm.deals.title') }}
              <v-spacer />
              <v-btn v-if="canCreateDeal" size="small" variant="tonal" prepend-icon="mdi-plus" data-testid="contact-new-deal" @click="dealDialog = true">{{ t('crm.deals.new') }}</v-btn>
            </v-card-title>
            <v-list density="compact">
              <v-list-item
                v-for="deal in detail!.deals"
                :key="deal.id"
                :to="deal.masked ? undefined : `/deals/${deal.id}`"
                :class="{ 'text-medium-emphasis': deal.masked }"
              >
                <v-list-item-title>
                  <template v-if="deal.masked"><v-icon size="14" class="mr-1">mdi-lock-outline</v-icon>{{ t('crm.common.private') }}</template>
                  <template v-else>{{ deal.title }}</template>
                </v-list-item-title>
                <v-list-item-subtitle>
                  <span class="stage-dot" :style="{ background: deal.stage?.color ?? '#CBD5E1' }" />{{ deal.stage?.name }}
                  <span v-if="deal.value"> · {{ formatMoney(deal.value, deal.currency ?? lookups.currency.value, locale) }}</span>
                </v-list-item-subtitle>
              </v-list-item>
              <v-list-item v-if="!detail!.deals.length">
                <v-list-item-subtitle>{{ t('crm.deals.none') }}</v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </v-card>

          <ContactSeatPurchases :contact-id="contact.id" />

          <v-card v-if="detail!.appointments.length" elevation="0" border>
            <v-card-title class="text-subtitle-1">{{ t('crm.contacts.appointments') }}</v-card-title>
            <v-list density="compact">
              <v-list-item v-for="a in detail!.appointments" :key="a.id" :class="{ 'text-medium-emphasis': a.masked }">
                <v-list-item-title>{{ a.masked ? t('crm.common.private') : a.title }}</v-list-item-title>
                <v-list-item-subtitle>{{ formatDateTime(a.starts_at, locale) }}<span v-if="a.status"> · {{ a.status }}</span></v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </v-card>
        </v-col>

        <v-col cols="12" md="7">
          <!-- The customer conversation (root docs/36); a message also lands on the timeline below. -->
          <ConversationCard :contact-id="contact.id" :person-name="contact.name" @changed="timeline?.load()" />

          <v-card elevation="0" border>
            <v-card-title class="text-subtitle-1">{{ t('crm.activities.title') }}</v-card-title>
            <v-card-text>
              <ActivityTimeline ref="timeline" :contact-id="contact.id" :can-log="canEdit" @changed="load(id)" />
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <ContactFormDialog
      v-model="editing"
      :contact="contact"
      :assignees="lookups.assignees.value"
      :descriptors="detail?.customFields ?? []"
      :values="detail?.custom ?? []"
      :saving="saving"
      :error="error"
      @save="save"
    />

    <DealFormDialog
      v-model="dealDialog"
      :deal="null"
      :contact="contact ? { id: contact.id, name: contact.name ?? '' } : null"
      :pipelines="lookups.pipelines.value"
      :default-pipeline-id="lookups.defaultPipeline.value?.id ?? null"
      :assignees="lookups.assignees.value"
      :currency="lookups.currency.value"
      :descriptors="[]"
      :values="[]"
      :saving="saving"
      :error="error"
      @save="saveDeal"
    />

    <v-dialog v-model="confirmingDelete" max-width="440">
      <v-card>
        <v-card-title>{{ t('crm.contacts.deleteTitle') }}</v-card-title>
        <v-card-text>{{ t('crm.contacts.deleteBody') }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirmingDelete = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="saving" @click="doDelete">{{ t('common.actions.delete') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.stage-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
</style>
