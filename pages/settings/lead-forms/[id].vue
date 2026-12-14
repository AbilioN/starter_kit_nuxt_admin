<script setup lang="ts">
import { emptyLeadForm, type LeadFormDraft, type LeadFormField, type LeadFormFieldOption, type LeadFormTextKey } from '~/types/leadForms';
import { draftOf } from '~/services/LeadFormService';
import { PANEL_LANGUAGES } from '~/utils/languages';

/**
 * One lead form (root docs/35 §5): its details, the fields it asks, its
 * wording, and the three ways to put it on a website. `new` as the id starts
 * an empty one. Blank texts are stored blank, so the default in the form's
 * language stands in (shown as each field's placeholder).
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const notification = useNotification();
const lookups = useCrmLookups();
const editor = useLeadFormEditor();
const { form, options, loading, saving, notFound, error, fieldErrors } = editor;

const id = computed(() => String(route.params.id));
const isNew = computed(() => id.value === 'new');

const draft = reactive<LeadFormDraft>(emptyLeadForm('en'));
const reset = (next: LeadFormDraft) => Object.assign(draft, JSON.parse(JSON.stringify(next)) as LeadFormDraft);

const languageLabel = (code: string) => PANEL_LANGUAGES.find(l => l.code === code)?.label ?? code.toUpperCase();
const localeItems = computed(() => {
  const codes = new Set(options.value?.locales ?? []);
  codes.add(draft.locale);
  return [...codes].map(code => ({ title: languageLabel(code), value: code }));
});

const pipelineItems = computed(() => [
  { title: t('leadForms.details.pipelineDefault'), value: null },
  ...lookups.activePipelines.value.map(p => ({ title: p.name, value: p.id })),
]);
const assigneeItems = computed(() => [
  { title: t('leadForms.details.responsibleNone'), value: null },
  ...lookups.assignees.value.map(a => ({ title: a.name, value: a.id })),
]);

/* ── fields ───────────────────────────────────────────────────────────── */

const catalogue = computed<LeadFormFieldOption[]>(() => [
  ...(options.value?.fields.built_in ?? []),
  ...(options.value?.fields.custom ?? []),
]);
const describe = (key: string) => catalogue.value.find(o => o.key === key) ?? null;
const fieldName = (field: LeadFormField) => describe(field.key)?.label ?? field.key;
const hostOf = (key: string) => (key.startsWith('deals.') ? 'deals' : key.startsWith('contacts.') ? 'contacts' : null);
/** What a developer posts: `deals.cf_3` is sent as `deal_cf_3`. */
const inputName = (key: string) => key.replace(/^deals\./, 'deal_').replace(/^contacts\./, 'contact_');

const addable = computed(() => catalogue.value.filter(o => !draft.fields.some(f => f.key === o.key)));
const toAdd = ref<string | null>(null);
const addField = (key: string | null) => {
  if (!key) return;
  draft.fields.push({ key, required: false, label: null });
  nextTick(() => { toAdd.value = null; });
};
const move = (index: number, by: -1 | 1) => {
  const j = index + by;
  if (j < 0 || j >= draft.fields.length) return;
  const list = draft.fields;
  [list[index], list[j]] = [list[j], list[index]];
};
const removeField = (index: number) => draft.fields.splice(index, 1);
const asksForReply = computed(() => draft.fields.some(f => f.key === 'email' || f.key === 'phone'));

/* ── texts ────────────────────────────────────────────────────────────── */

const textKeys: LeadFormTextKey[] = ['title', 'intro', 'submit_label', 'success_message', 'consent_label', 'privacy_url'];
const longText = (key: LeadFormTextKey) => key === 'intro' || key === 'success_message';
const defaultText = (key: LeadFormTextKey) => options.value?.default_texts[draft.locale]?.[key] ?? '';

const err = (key: string) => fieldErrors.value[key]?.[0];

/* ── save, share, retire ─────────────────────────────────────────────── */

const save = async () => {
  if (await editor.save(draft)) {
    notification.success(t(isNew.value ? 'leadForms.editor.created' : 'leadForms.editor.saved'));
    if (form.value) {
      reset(draftOf(form.value));
      if (isNew.value) router.replace(`/settings/lead-forms/${form.value.id}`);
    }
  }
};

const iframeSnippet = computed(() => form.value
  ? `<iframe src="${form.value.urls.page}" title="${t('leadForms.share.frameTitle')}" style="width:100%;min-height:640px;border:0"></iframe>`
  : '');
const scriptSnippet = computed(() => form.value ? `<script src="${form.value.urls.embed_script}" async><\/script>` : '');
const developerFields = computed(() => [
  ...draft.fields.map(f => `${inputName(f.key)}${f.required ? ' *' : ''}`),
  'consent = 1 *',
  'page_url, utm_source, utm_medium, utm_campaign, utm_term, utm_content',
]);

const copied = ref<string | null>(null);
const copy = async (what: string, text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = what;
    setTimeout(() => { if (copied.value === what) copied.value = null; }, 2000);
  } catch {
    notification.error(t('leadForms.share.copyFailed'));
  }
};

const previewKey = ref(0);
const confirmingRegenerate = ref(false);
const doRegenerate = async () => {
  if (await editor.regenerateKey()) {
    notification.success(t('leadForms.share.regenerated'));
    previewKey.value++;
  }
  confirmingRegenerate.value = false;
};

const confirmingDelete = ref(false);
const doDelete = async () => {
  if (await editor.remove()) {
    notification.success(t('leadForms.editor.deleted'));
    router.push('/settings/lead-forms');
  }
  confirmingDelete.value = false;
};

onMounted(async () => {
  lookups.load();
  await editor.load(isNew.value ? null : id.value);
  if (form.value) reset(draftOf(form.value));
  else if (options.value) reset(emptyLeadForm(options.value.default_locale));
});
</script>

<template>
  <div class="pb-16">
    <div class="d-flex align-center flex-wrap ga-2 mb-4">
      <v-btn icon="mdi-arrow-left" variant="text" to="/settings/lead-forms" :aria-label="t('leadForms.editor.back')" />
      <h1 class="text-h4 font-weight-bold" data-testid="lead-form-title">{{ isNew ? t('leadForms.editor.newTitle') : (form?.name ?? '') }}</h1>
      <v-spacer />
      <v-btn v-if="form" variant="text" color="error" prepend-icon="mdi-delete-outline" data-testid="lead-form-delete" @click="confirmingDelete = true">{{ t('leadForms.editor.delete') }}</v-btn>
      <v-btn color="primary" variant="flat" :loading="saving" :disabled="loading || notFound" prepend-icon="mdi-content-save" data-testid="lead-form-save" @click="save">{{ t('leadForms.editor.save') }}</v-btn>
    </div>

    <v-alert v-if="notFound" type="info" variant="tonal">{{ t('leadForms.editor.notFound') }}</v-alert>
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable data-testid="lead-form-error" @click:close="error = null">{{ error }}</v-alert>
    <v-progress-linear v-if="loading" indeterminate class="mb-2" />

    <v-row v-if="!notFound && options">
      <v-col cols="12" lg="7">
        <!-- Details -->
        <v-card elevation="0" border class="mb-4">
          <v-card-title class="text-subtitle-1">{{ t('leadForms.sections.details') }}</v-card-title>
          <v-card-text>
            <v-text-field v-model="draft.name" :label="t('leadForms.details.name')" :hint="t('leadForms.details.nameHint')" persistent-hint :error-messages="err('name')" maxlength="120" data-testid="lead-form-name" class="mb-3" />
            <v-row dense>
              <v-col cols="12" sm="6">
                <v-select v-model="draft.locale" :items="localeItems" :label="t('leadForms.details.locale')" :error-messages="err('locale')" data-testid="lead-form-locale" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-select v-model="draft.pipeline_id" :items="pipelineItems" :label="t('leadForms.details.pipeline')" :error-messages="err('pipeline_id')" data-testid="lead-form-pipeline" />
              </v-col>
              <v-col cols="12" sm="6">
                <v-select v-model="draft.assigned_admin_id" :items="assigneeItems" :label="t('leadForms.details.responsible')" :error-messages="err('assigned_admin_id')" data-testid="lead-form-responsible" />
              </v-col>
              <v-col cols="12" sm="6" class="d-flex flex-column">
                <v-switch v-model="draft.is_active" color="primary" density="compact" hide-details :label="t('leadForms.details.active')" data-testid="lead-form-active" />
                <v-switch v-model="draft.notify_by_email" color="primary" density="compact" hide-details :label="t('leadForms.details.notifyByEmail')" />
              </v-col>
            </v-row>
            <p class="text-caption text-medium-emphasis mt-2 mb-0">{{ t('leadForms.details.notifyHint') }}</p>
          </v-card-text>
        </v-card>

        <!-- Fields -->
        <v-card elevation="0" border class="mb-4">
          <v-card-title class="text-subtitle-1">{{ t('leadForms.sections.fields') }}</v-card-title>
          <v-card-text>
            <p class="text-body-2 text-medium-emphasis mb-3">{{ t('leadForms.fields.hint') }}</p>
            <v-alert v-if="err('fields') || !asksForReply" type="warning" variant="tonal" density="compact" class="mb-3" data-testid="lead-form-fields-error">
              {{ err('fields') ?? t('leadForms.fields.needsReply') }}
            </v-alert>

            <div v-for="(field, index) in draft.fields" :key="field.key" class="field-row py-2" :data-testid="`lead-form-field-${field.key}`">
              <div class="d-flex align-center flex-wrap ga-2">
                <div class="flex-grow-1">
                  <span class="font-weight-medium">{{ fieldName(field) }}</span>
                  <v-chip v-if="hostOf(field.key)" size="x-small" variant="tonal" class="ml-2">{{ t(`leadForms.fields.hosts.${hostOf(field.key)}`) }}</v-chip>
                  <v-chip v-if="!describe(field.key)" size="x-small" color="warning" variant="tonal" class="ml-2">{{ t('leadForms.fields.unavailable') }}</v-chip>
                </div>
                <v-checkbox
                  v-model="field.required"
                  :disabled="field.key === 'name'"
                  :label="t('leadForms.fields.required')"
                  density="compact"
                  hide-details
                  class="flex-grow-0"
                  :data-testid="`lead-form-required-${field.key}`"
                />
                <v-btn icon="mdi-arrow-up" size="x-small" variant="text" :disabled="index === 0" :aria-label="t('leadForms.fields.up')" @click="move(index, -1)" />
                <v-btn icon="mdi-arrow-down" size="x-small" variant="text" :disabled="index === draft.fields.length - 1" :aria-label="t('leadForms.fields.down')" @click="move(index, 1)" />
                <v-btn icon="mdi-close" size="x-small" variant="text" :disabled="field.key === 'name'" :aria-label="t('leadForms.fields.remove')" :data-testid="`lead-form-remove-${field.key}`" @click="removeField(index)" />
              </div>
              <v-text-field
                v-model="field.label"
                :label="t('leadForms.fields.label')"
                :placeholder="fieldName(field)"
                persistent-placeholder
                density="compact"
                maxlength="200"
                :error-messages="err(`fields.${index}.key`) ?? err(`fields.${index}.label`)"
                :hide-details="!err(`fields.${index}.key`) && !err(`fields.${index}.label`)"
                class="mt-1"
              />
            </div>

            <v-autocomplete
              v-model="toAdd"
              :items="addable"
              item-title="label"
              item-value="key"
              :label="t('leadForms.fields.add')"
              prepend-inner-icon="mdi-plus"
              density="compact"
              class="mt-3"
              hide-details
              clearable
              data-testid="lead-form-add-field"
              @update:model-value="addField"
            >
              <template #item="{ props: itemProps, item }">
                <v-list-item v-bind="itemProps" :subtitle="item.raw.host ? t(`leadForms.fields.hosts.${item.raw.host}`) : t('leadForms.fields.builtIn')" />
              </template>
            </v-autocomplete>
          </v-card-text>
        </v-card>

        <!-- Texts -->
        <v-card elevation="0" border class="mb-4">
          <v-card-title class="text-subtitle-1">{{ t('leadForms.sections.texts') }}</v-card-title>
          <v-card-text>
            <p class="text-body-2 text-medium-emphasis mb-5">{{ t('leadForms.texts.hint', { language: languageLabel(draft.locale) }) }}</p>
            <template v-for="key in textKeys" :key="key">
              <v-textarea
                v-if="longText(key)"
                v-model="draft.texts[key]"
                :label="t(`leadForms.texts.${key}`)"
                :placeholder="defaultText(key)"
                persistent-placeholder
                rows="2"
                auto-grow
                :error-messages="err(`texts.${key}`)"
                class="mb-2"
              />
              <v-text-field
                v-else
                v-model="draft.texts[key]"
                :label="t(`leadForms.texts.${key}`)"
                :placeholder="defaultText(key) || (key === 'privacy_url' ? 'https://' : '')"
                persistent-placeholder
                :error-messages="err(`texts.${key}`)"
                :data-testid="`lead-form-text-${key}`"
                class="mb-2"
              />
            </template>
            <v-text-field
              v-model="draft.redirect_url"
              :label="t('leadForms.texts.redirect_url')"
              :hint="t('leadForms.texts.redirectHint')"
              persistent-hint
              placeholder="https://"
              persistent-placeholder
              :error-messages="err('redirect_url')"
            />
          </v-card-text>
        </v-card>
      </v-col>

      <!-- Share -->
      <v-col cols="12" lg="5">
        <v-card elevation="0" border class="share-card">
          <v-card-title class="text-subtitle-1">{{ t('leadForms.sections.share') }}</v-card-title>
          <v-card-text v-if="!form" class="text-medium-emphasis" data-testid="lead-form-save-first">{{ t('leadForms.share.saveFirst') }}</v-card-text>
          <v-card-text v-else>
            <div class="mb-4">
              <div class="d-flex align-center">
                <span class="font-weight-medium">{{ t('leadForms.share.link') }}</span>
                <v-spacer />
                <v-btn size="small" variant="text" :prepend-icon="copied === 'link' ? 'mdi-check' : 'mdi-content-copy'" @click="copy('link', form.urls.page)">{{ copied === 'link' ? t('leadForms.share.copied') : t('leadForms.share.copy') }}</v-btn>
                <v-btn size="small" variant="text" prepend-icon="mdi-open-in-new" :href="form.urls.page" target="_blank" rel="noopener">{{ t('leadForms.share.open') }}</v-btn>
              </div>
              <p class="text-caption text-medium-emphasis mb-1">{{ t('leadForms.share.linkHint') }}</p>
              <code class="snippet" data-testid="lead-form-link">{{ form.urls.page }}</code>
            </div>

            <div class="mb-4">
              <div class="d-flex align-center">
                <span class="font-weight-medium">{{ t('leadForms.share.script') }}</span>
                <v-spacer />
                <v-btn size="small" variant="text" :prepend-icon="copied === 'script' ? 'mdi-check' : 'mdi-content-copy'" @click="copy('script', scriptSnippet)">{{ copied === 'script' ? t('leadForms.share.copied') : t('leadForms.share.copy') }}</v-btn>
              </div>
              <p class="text-caption text-medium-emphasis mb-1">{{ t('leadForms.share.scriptHint') }}</p>
              <code class="snippet" data-testid="lead-form-script">{{ scriptSnippet }}</code>
            </div>

            <div class="mb-4">
              <div class="d-flex align-center">
                <span class="font-weight-medium">{{ t('leadForms.share.iframe') }}</span>
                <v-spacer />
                <v-btn size="small" variant="text" :prepend-icon="copied === 'iframe' ? 'mdi-check' : 'mdi-content-copy'" @click="copy('iframe', iframeSnippet)">{{ copied === 'iframe' ? t('leadForms.share.copied') : t('leadForms.share.copy') }}</v-btn>
              </div>
              <p class="text-caption text-medium-emphasis mb-1">{{ t('leadForms.share.iframeHint') }}</p>
              <code class="snippet">{{ iframeSnippet }}</code>
            </div>

            <v-expansion-panels variant="accordion" class="mb-4">
              <v-expansion-panel :title="t('leadForms.share.developers')">
                <v-expansion-panel-text>
                  <p class="text-body-2">{{ t('leadForms.share.developersHint') }}</p>
                  <code class="snippet mb-2">POST {{ form.urls.submit }}</code>
                  <ul class="text-body-2 pl-4" data-testid="lead-form-developer-fields">
                    <li v-for="line in developerFields" :key="line"><code>{{ line }}</code></li>
                  </ul>
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>

            <div class="d-flex align-center mb-1">
              <span class="font-weight-medium">{{ t('leadForms.share.preview') }}</span>
              <v-spacer />
              <v-btn size="small" variant="text" color="warning" prepend-icon="mdi-refresh" data-testid="lead-form-regenerate" @click="confirmingRegenerate = true">{{ t('leadForms.share.regenerate') }}</v-btn>
            </div>
            <p class="text-caption text-medium-emphasis mb-2">{{ t('leadForms.share.previewHint') }}</p>
            <iframe :key="`${form.public_key}-${previewKey}`" :src="form.urls.page" :title="t('leadForms.share.preview')" class="preview" data-testid="lead-form-preview" />
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>

    <v-dialog v-model="confirmingRegenerate" max-width="480">
      <v-card>
        <v-card-title>{{ t('leadForms.share.regenerateTitle') }}</v-card-title>
        <v-card-text>{{ t('leadForms.share.regenerateBody') }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirmingRegenerate = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="warning" variant="flat" :loading="saving" data-testid="lead-form-regenerate-confirm" @click="doRegenerate">{{ t('leadForms.share.regenerate') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog v-model="confirmingDelete" max-width="480">
      <v-card>
        <v-card-title>{{ t('leadForms.editor.deleteTitle') }}</v-card-title>
        <v-card-text>{{ t('leadForms.editor.deleteBody') }}</v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="confirmingDelete = false">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="error" variant="flat" :loading="saving" data-testid="lead-form-delete-confirm" @click="doDelete">{{ t('leadForms.editor.delete') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.field-row + .field-row { border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.snippet {
  display: block;
  padding: 8px 10px;
  border-radius: 6px;
  background: rgba(var(--v-theme-on-surface), 0.05);
  font-size: 12px;
  word-break: break-all;
  white-space: pre-wrap;
}
.preview { width: 100%; min-height: 560px; border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); border-radius: 8px; background: #f6f7f9; }
@media (min-width: 1280px) { .share-card { position: sticky; top: 80px; } }
</style>
