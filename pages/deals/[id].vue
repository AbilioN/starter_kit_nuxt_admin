<script setup lang="ts">
import CustomFieldValue from '~/components/CustomFields/CustomFieldValue.vue';
import ActivityTimeline from '~/components/crm/ActivityTimeline.vue';
import ConversationCard from '~/components/crm/ConversationCard.vue';
import DealFormDialog from '~/components/crm/DealFormDialog.vue';
import DealEventsCard from '~/components/events/DealEventsCard.vue';
import DealProposalsCard from '~/components/proposals/DealProposalsCard.vue';
import { formatDateTime, formatMoney } from '~/utils/crm';
import type { DealDraft } from '~/types/crm';

definePageMeta({ middleware: ['auth'] });

const { t, locale } = useI18n();
const route = useRoute();
const router = useRouter();
const notification = useNotification();
const { hasPermission } = usePermissions();
const { detail, loading, saving, error, forbidden, load, update, move, remove } = useDealRecord();
const lookups = useCrmLookups();

const id = computed(() => String(route.params.id));
const deal = computed(() => detail.value?.deal ?? null);
const contact = computed(() => (deal.value?.contact && !Array.isArray(deal.value.contact) ? deal.value.contact : null));
const timeline = ref<InstanceType<typeof ActivityTimeline> | null>(null);

const canEdit = computed(() => hasPermission('deal-update'));
const canDelete = computed(() => hasPermission('deal-delete'));
/** The events list for a deal needs only `deal-read`, which reading this page already took. */
const canSeeEvents = computed(() => hasPermission('deal-read'));
/** A proposal is changed with `proposal-manage` and the right to change the deal (docs/32 §5.3). */
const canPropose = computed(() => canEdit.value && hasPermission('proposal-manage'));

/** This deal's pipeline, its active stages in order: the stepper. */
const stages = computed(() => lookups.activeStagesOf(deal.value?.pipeline_id));

const values = computed(() => (detail.value?.custom ?? [])
  .map(value => ({ value, descriptor: detail.value?.customFields.find(f => f.field === value.field) }))
  .filter(pair => !!pair.descriptor && pair.value.text));

/* ── stage ───────────────────────────────────────────────────────────── */

const losing = ref<string | null>(null);
const lostReason = ref('');

const pickStage = async (stageId: string) => {
  if (!deal.value || stageId === deal.value.stage_id) return;

  const stage = stages.value.find(s => s.id === stageId);
  if (stage?.outcome === 'lost') {
    losing.value = stageId;
    lostReason.value = '';
    return;
  }

  if (await move(id.value, stageId)) notification.success(t('crm.deals.moved', { stage: stage?.name ?? '' }));
};

const confirmLost = async () => {
  if (!losing.value) return;
  const stageId = losing.value;
  losing.value = null;
  await move(id.value, stageId, lostReason.value.trim() || null);
};

/* ── edit / delete ───────────────────────────────────────────────────── */

const editing = ref(false);

const save = async (draft: DealDraft) => {
  const ignored = await update(id.value, draft);
  if (ignored === null) return;
  editing.value = false;
  if (ignored.length) notification.warning(t('crm.common.someFieldsIgnored', { count: ignored.length }));
  else notification.success(t('crm.common.saved'));
};

const confirmingDelete = ref(false);

const doDelete = async () => {
  const back = contact.value ? `/contacts/${contact.value.id}` : '/deals';
  if (await remove(id.value)) {
    notification.success(t('crm.deals.deleted'));
    router.push(back);
  }
  confirmingDelete.value = false;
};

onMounted(() => {
  load(id.value);
  lookups.load();
});
watch(id, (next) => load(next));
</script>

<template>
  <div class="pb-16">
    <v-btn variant="text" prepend-icon="mdi-arrow-left" class="mb-2 px-1" to="/deals">{{ t('crm.deals.title') }}</v-btn>

    <v-progress-linear v-if="loading && !detail" indeterminate />

    <v-alert v-if="forbidden" type="info" variant="tonal" icon="mdi-lock-outline">{{ t('crm.deals.notYours') }}</v-alert>
    <v-alert v-else-if="error && !editing" type="error" variant="tonal" class="mb-4" closable @click:close="error = null">{{ error }}</v-alert>

    <template v-if="deal && !forbidden">
      <div class="d-flex align-start justify-space-between flex-wrap ga-2 mb-4">
        <div>
          <h1 class="text-h4 font-weight-bold" data-testid="deal-heading">{{ deal.title }}</h1>
          <div class="text-body-1 text-medium-emphasis">
            <NuxtLink v-if="contact" :to="`/contacts/${contact.id}`">{{ contact.name }}</NuxtLink>
            <span v-if="deal.pipeline"> · {{ deal.pipeline.name }}</span>
            <span v-if="deal.value"> · {{ formatMoney(deal.value, deal.currency ?? lookups.currency.value, locale) }}</span>
          </div>
        </div>
        <div class="d-flex ga-2">
          <v-btn v-if="canEdit" variant="outlined" prepend-icon="mdi-pencil" data-testid="deal-edit" @click="editing = true">{{ t('common.actions.edit') }}</v-btn>
          <v-btn v-if="canDelete" variant="outlined" color="error" prepend-icon="mdi-delete-outline" @click="confirmingDelete = true">{{ t('common.actions.delete') }}</v-btn>
        </div>
      </div>

      <v-card elevation="0" border class="mb-4">
        <v-card-text>
          <div class="d-flex flex-wrap ga-2" data-testid="deal-stages">
            <v-btn
              v-for="stage in stages"
              :key="stage.id"
              :variant="stage.id === deal.stage_id ? 'flat' : 'outlined'"
              :color="stage.id === deal.stage_id ? 'primary' : undefined"
              :disabled="!canEdit || saving"
              size="small"
              :data-testid="`deal-stage-${stage.name}`"
              @click="pickStage(stage.id)"
            >
              <v-icon v-if="stage.outcome === 'won'" start size="16">mdi-trophy-outline</v-icon>
              <v-icon v-else-if="stage.outcome === 'lost'" start size="16">mdi-close-circle-outline</v-icon>
              {{ stage.name }}
            </v-btn>
          </div>
          <p v-if="deal.outcome === 'won'" class="text-body-2 text-success mt-3 mb-0">{{ t('crm.deals.wonOn', { date: formatDateTime(deal.won_at, locale) }) }}</p>
          <p v-else-if="deal.outcome === 'lost'" class="text-body-2 mt-3 mb-0">
            {{ t('crm.deals.lostOn', { date: formatDateTime(deal.lost_at, locale) }) }}<span v-if="deal.lost_reason"> — {{ deal.lost_reason }}</span>
          </p>
        </v-card-text>
      </v-card>

      <v-row>
        <v-col cols="12" md="5">
          <v-card elevation="0" border class="mb-4">
            <v-card-title class="text-subtitle-1">{{ t('crm.deals.details') }}</v-card-title>
            <v-card-text>
              <v-list density="compact" class="py-0">
                <v-list-item prepend-icon="mdi-account-tie-outline" :title="deal.assigned_to ?? t('crm.common.unassigned')" :subtitle="t('crm.common.assignedTo')" />
                <v-list-item prepend-icon="mdi-calendar-plus" :title="formatDateTime(deal.created_at, locale)" :subtitle="t('crm.common.created')" />
              </v-list>
              <div v-if="values.length" class="d-flex flex-wrap mt-2">
                <CustomFieldValue v-for="pair in values" :key="pair.value.field" :descriptor="pair.descriptor!" :value="pair.value" />
              </div>
            </v-card-text>
          </v-card>

          <!-- Which website form brought it, from where (root docs/35 §5). -->
          <v-card v-if="deal.lead" elevation="0" border class="mb-4" data-testid="deal-lead">
            <v-card-title class="text-subtitle-1">{{ t('crm.deals.lead.title') }}</v-card-title>
            <v-card-text>
              <v-list density="compact" class="py-0">
                <v-list-item prepend-icon="mdi-form-select" :title="deal.lead.form_name ?? '—'" :subtitle="t('crm.deals.lead.form')" data-testid="deal-lead-form" />
                <v-list-item v-if="deal.lead.submitted_at" prepend-icon="mdi-send-outline" :title="formatDateTime(deal.lead.submitted_at, locale)" :subtitle="t('crm.deals.lead.sentAt')" />
                <v-list-item v-if="deal.lead.page_url" prepend-icon="mdi-web" :subtitle="t('crm.deals.lead.page')">
                  <v-list-item-title class="text-wrap"><a :href="deal.lead.page_url" target="_blank" rel="noopener noreferrer">{{ deal.lead.page_url }}</a></v-list-item-title>
                </v-list-item>
                <v-list-item v-if="deal.lead.utm" prepend-icon="mdi-bullhorn-outline" :subtitle="t('crm.deals.lead.campaign')">
                  <v-list-item-title class="text-wrap" data-testid="deal-lead-utm">{{ Object.entries(deal.lead.utm).map(([k, v]) => `${k}: ${v}`).join(' · ') }}</v-list-item-title>
                </v-list-item>
                <v-list-item v-if="deal.lead.consent_text" prepend-icon="mdi-shield-check-outline" :subtitle="t('crm.deals.lead.consent')">
                  <v-list-item-title class="text-wrap">“{{ deal.lead.consent_text }}”</v-list-item-title>
                </v-list-item>
              </v-list>
            </v-card-text>
          </v-card>

          <DealEventsCard v-if="canSeeEvents" :deal-id="deal.id" :can-book="canEdit && deal.outcome !== 'lost'" />

          <DealProposalsCard :deal-id="deal.id" :deal-title="deal.title" :can-create="canPropose && deal.outcome !== 'lost'" />

          <v-card elevation="0" border>
            <v-card-title class="text-subtitle-1">{{ t('crm.deals.history') }}</v-card-title>
            <v-list density="compact">
              <v-list-item v-for="(row, i) in detail!.history" :key="i">
                <v-list-item-title class="text-body-2">
                  <template v-if="row.from_label">{{ row.from_label }} → </template>{{ row.to_label }}
                </v-list-item-title>
                <v-list-item-subtitle>{{ formatDateTime(row.created_at, locale) }}</v-list-item-subtitle>
              </v-list-item>
            </v-list>
          </v-card>
        </v-col>

        <v-col cols="12" md="7">
          <!-- The customer conversation (root docs/36), through this deal. -->
          <ConversationCard v-if="contact" :contact-id="contact.id" :deal-id="deal.id" :person-name="contact.name" @changed="timeline?.load()" />

          <v-card elevation="0" border>
            <v-card-title class="text-subtitle-1">{{ t('crm.activities.title') }}</v-card-title>
            <v-card-text>
              <ActivityTimeline ref="timeline" :deal-id="deal.id" :can-log="canEdit" />
            </v-card-text>
          </v-card>
        </v-col>
      </v-row>
    </template>

    <DealFormDialog
      v-model="editing"
      :deal="deal"
      :pipelines="lookups.pipelines.value"
      :default-pipeline-id="deal?.pipeline_id ?? null"
      :assignees="lookups.assignees.value"
      :currency="lookups.currency.value"
      :descriptors="detail?.customFields ?? []"
      :values="detail?.custom ?? []"
      :saving="saving"
      :error="error"
      @save="save"
    />

    <v-dialog :model-value="!!losing" max-width="440" @update:model-value="losing = null">
      <v-card>
        <v-card-title>{{ t('crm.deals.lostTitle') }}</v-card-title>
        <v-card-text>
          <v-text-field v-model="lostReason" :label="t('crm.deals.lostReason')" variant="outlined" density="compact" autofocus hide-details data-testid="deal-lost-reason" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="losing = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" data-testid="deal-lost-confirm" @click="confirmLost">{{ t('crm.deals.markLost') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="confirmingDelete" max-width="440">
      <v-card>
        <v-card-title>{{ t('crm.deals.deleteTitle') }}</v-card-title>
        <v-card-text>{{ t('crm.deals.deleteBody') }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirmingDelete = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="saving" @click="doDelete">{{ t('common.actions.delete') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>
