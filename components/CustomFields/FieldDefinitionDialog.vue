<script setup lang="ts">
import type {
  CreateCustomFieldRequest,
  CustomFieldDefinition,
  CustomFieldHost,
  CustomFieldRoleOption,
  CustomFieldTypeOption,
  UpdateCustomFieldRequest,
} from '~/types/custom-fields';

const props = defineProps<{
  modelValue: boolean;
  host: CustomFieldHost;
  types: CustomFieldTypeOption[];
  roles: CustomFieldRoleOption[];
  locales: string[];
  /** The tenant's default — the tab that opens, and the one marked. */
  defaultLocale?: string;
  saving: boolean;
  /**
   * Present means CORRECTING one that exists; absent means inventing one.
   *
   * One dialog for both, because the two forms are the same form minus two
   * controls. A separate edit dialog would be this file copied, and the copy
   * would drift the first time a type is added.
   */
  definition?: CustomFieldDefinition | null;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', open: boolean): void;
  (e: 'submit', payload: CreateCustomFieldRequest): void;
  (e: 'update', id: string, payload: UpdateCustomFieldRequest): void;
}>();

const { state: impersonation } = useImpersonation();

/**
 * A GodAdmin support session may read everything and write nothing —
 * ImpersonationGuard refuses every non-GET on the api group unless the token
 * carries `impersonation:write`. No screen in this panel gates a write on that
 * today, and a screen whose save runs DDL against the tenant's own database is
 * the worst place to discover it as a 403.
 */
const canWrite = computed(() => !impersonation.value.active || impersonation.value.can_write === true);

const isEditing = computed(() => !!props.definition);

/**
 * The draft is owned HERE, in local refs, and never written back into the
 * composable's shared state.
 *
 * The panel has already paid for the other arrangement twice: a child that
 * adopts an empty model before its async parent resolves silently persisted an
 * empty body once, and a composable that mutates on call froze the app with
 * "Maximum recursive updates exceeded".
 */
const fieldType = ref<string>('text');
const isFilterable = ref(false);
const slot = ref<string | null>(null);
const section = ref<string | null>(null);
const icon = ref<string | null>(null);
const colour = ref<string | null>(null);
const colourDark = ref<string | null>(null);
const isRequired = ref(false);

/**
 * Which languages get a tab.
 *
 * The tenant's OFFERED languages, plus any this field has already been named
 * in. The second half is not a nicety: `TenantLocales::available()` is wider
 * than `enabled()` on purpose, because a label authored before a language was
 * switched off must still render and still save. Drawing only the enabled set
 * would show a Portuguese-only field as having no name at all, and the first
 * save would look like it had silently lost one.
 */
const labelLocales = computed(() => {
  const written = Object.keys(props.definition?.labels ?? {});

  return [...props.locales, ...written.filter(locale => !props.locales.includes(locale))];
});

/** A language this field carries but the workspace no longer offers. */
const isRetiredLocale = (locale: string) => !props.locales.includes(locale);

/**
 * One entry per language, so a tab can be empty without being an error.
 *
 * Seeded at SETUP, not only from the watch below. The dialog is mounted with
 * `v-if` and opened in the same tick, so `modelValue` is already true on its
 * first render — a watch without `immediate` does not fire for that open, and
 * the window items rendered `labels[locale].label` against an empty object.
 * That threw "Cannot read properties of undefined" on every open and the whole
 * language section rendered as nothing.
 */
const blankLabels = (locales: string[]) =>
  Object.fromEntries(locales.map(l => [l, { label: '', help_text: '' }]));

const labels = ref<Record<string, { label: string; help_text: string }>>(blankLabels(props.locales));
const openingLocale = () =>
  (props.defaultLocale && props.locales.includes(props.defaultLocale))
    ? props.defaultLocale
    : (props.locales[0] ?? '');

const activeLocale = ref<string>(openingLocale());

/**
 * The tenant's option list, for `select`.
 *
 * Held as a flat array here and shaped into `{options: [...]}` on submit,
 * because that is the storage shape and a form is easier to reason about as a
 * list. `saved` marks an option that already existed when the dialog opened:
 * its KEY is what every row of data holds, so it is frozen for the same reason
 * a status slug is — a handle that moves is not a handle. The label beside it
 * stays editable, which is the whole point.
 */
type OptionDraft = { key: string; labels: Record<string, string>; saved: boolean };

const options = ref<OptionDraft[]>([]);

/** A handle derived once from the first label, then never again. */
const deriveKey = (label: string, taken: string[]): string => {
  const base = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'option';

  let key = base;
  let n = 2;
  while (taken.includes(key)) key = `${base}_${n++}`;

  return key;
};

const addOption = () => options.value.push({ key: '', labels: {}, saved: false });

const removeOption = (index: number) => {
  // Removing an option a row may already hold does NOT erase that row: the
  // stored key stays in the column and the value renders as the bare key,
  // which is the documented behaviour for a retired option. Saying so beats
  // letting somebody discover it.
  options.value.splice(index, 1);
};

const roleRules = ref<Record<'hidden' | 'readonly' | 'required', string[]>>({
  hidden: [],
  readonly: [],
  required: [],
});

/** Per-field errors from the server's 422, keyed the way Laravel sends them. */
const fieldErrors = ref<Record<string, string[]>>({});

const selectedType = computed(() => props.types.find(t => t.key === fieldType.value));

const slotOptions = computed(() => Object.entries(props.host.slots)
  .map(([value, title]) => ({ value, title })));

const sectionOptions = computed(() => Object.entries(props.host.sections)
  .map(([value, title]) => ({ value, title })));

const reset = () => {
  fieldErrors.value = {};

  const definition = props.definition;

  if (!definition) {
    fieldType.value = 'text';
    isFilterable.value = false;
    slot.value = null;
    section.value = null;
    icon.value = null;
    colour.value = null;
    colourDark.value = null;
    isRequired.value = false;
    roleRules.value = { hidden: [], readonly: [], required: [] };
    options.value = [];

    labels.value = blankLabels(props.locales);
    activeLocale.value = openingLocale();

    return;
  }

  fieldType.value = definition.field_type;
  isFilterable.value = definition.is_filterable;
  slot.value = definition.slot;
  section.value = definition.section;
  icon.value = definition.icon;
  colour.value = definition.colour;
  colourDark.value = definition.colour_dark;
  isRequired.value = definition.is_required;

  options.value = (definition.items?.options ?? []).map(option => ({
    key: option.key,
    labels: { ...(option.labels ?? {}) },
    saved: true,
  }));

  roleRules.value = {
    hidden: [...(definition.role_rules.hidden ?? [])],
    readonly: [...(definition.role_rules.readonly ?? [])],
    required: [...(definition.role_rules.required ?? [])],
  };

  // A copy, not a reference into the catalogue: cancelling must leave the
  // table exactly as it was, and the catalogue is shared state.
  labels.value = Object.fromEntries(labelLocales.value.map(locale => [locale, {
    label: definition.labels[locale]?.label ?? '',
    help_text: definition.labels[locale]?.help_text ?? '',
  }]));

  activeLocale.value = definition.labels[openingLocale()]
    ? openingLocale()
    : (Object.keys(definition.labels)[0] ?? openingLocale());
};

// `immediate` because the dialog is mounted already open; without it the first
// open renders against whatever setup left behind.
watch(() => props.modelValue, open => { if (open) reset(); }, { immediate: true });

// The locales arrive with the catalogue, which may resolve after this mounts.
watch(() => props.locales, () => { if (props.modelValue) reset(); }, { deep: true });

// Editing a different row without closing the dialog in between.
watch(() => props.definition?.id, () => { if (props.modelValue) reset(); });

/**
 * A field needs a name in at least one language; the rest of the tabs may stay
 * empty. That mirrors the send-time cascade the backend already runs for
 * templates: what a tenant OFFERS is never the same as what has been written,
 * and sending the language that exists beats sending nothing.
 */
const namedLocales = computed(() => Object.entries(labels.value)
  .filter(([, text]) => text.label.trim() !== ''));

const canSubmit = computed(() => namedLocales.value.length > 0 && !props.saving && canWrite.value);

/** Creating: only what was written. There is nothing yet to remove. */
const newLabels = () => Object.fromEntries(namedLocales.value.map(([locale, text]) => [
  locale,
  { label: text.label.trim(), help_text: text.help_text.trim() || null },
]));

/**
 * Editing: every tab this dialog DREW, cleared ones included.
 *
 * An emptied tab has to travel, because the backend merges — a locale it never
 * hears about keeps whatever it had. Filtering the blanks out here is what made
 * clearing a translation look like a save that silently did nothing: the person
 * deletes the Portuguese name, saves, and it comes back.
 *
 * Tabs the dialog never drew are still absent, and still untouched.
 */
const editedLabels = () => Object.fromEntries(labelLocales.value.map(locale => [
  locale,
  {
    label: (labels.value[locale]?.label ?? '').trim(),
    help_text: (labels.value[locale]?.help_text ?? '').trim() || null,
  },
]));

/**
 * Only for `select`, and `null` when there is nothing to say.
 *
 * Options with no label at all are dropped rather than saved as blanks — an
 * empty row is somebody who clicked Add and changed their mind, and the
 * backend would refuse it for a missing key anyway.
 */
const composedItems = () => {
  if (fieldType.value !== 'select') return undefined;

  const taken: string[] = [];
  const rows = options.value
    .map(option => {
      const labels = Object.fromEntries(
        Object.entries(option.labels).filter(([, text]) => (text ?? '').trim() !== ''),
      );
      const first = Object.values(labels)[0] ?? '';

      if (first === '' && option.key === '') return null;

      const key = option.key || deriveKey(first, taken);
      taken.push(key);

      return { key, labels };
    })
    .filter(Boolean);

  return rows.length > 0 ? { options: rows } : null;
};

const composedRules = () => ({
  hidden: roleRules.value.hidden,
  readonly: roleRules.value.readonly,
  required: roleRules.value.required,
});

const submit = () => {
  if (props.definition) {
    // No `field_type`, no `is_filterable`, no `host`. The endpoint would drop
    // them anyway; not sending them is what keeps that from being a surprise.
    emit('update', props.definition.id, {
      labels: editedLabels(),
      items: composedItems(),
      role_rules: composedRules(),
      slot: slot.value,
      section: section.value,
      icon: icon.value,
      colour: colour.value,
      colour_dark: colourDark.value,
      is_required: isRequired.value,
    });

    return;
  }

  emit('submit', {
    host: props.host.key,
    field_type: fieldType.value as CreateCustomFieldRequest['field_type'],
    is_filterable: isFilterable.value,
    slot: slot.value,
    section: section.value,
    icon: icon.value,
    colour: colour.value,
    colour_dark: colourDark.value,
    is_required: isRequired.value,
    labels: newLabels(),
    items: composedItems(),
    role_rules: composedRules(),
  });
};

defineExpose({ setFieldErrors: (errors: Record<string, string[]>) => { fieldErrors.value = errors; } });
</script>

<template>
  <v-dialog
    :model-value="props.modelValue"
    max-width="720"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <v-card>
      <v-card-title>
        {{ isEditing ? $t('pages.customFields.editField') : $t('pages.customFields.newField') }}
      </v-card-title>

      <v-card-text>
        <!--
          A support session may read everything and write nothing. No screen in
          this panel gates a write on that today, and a screen whose save runs
          DDL against the tenant's own database is the worst place to find out.
        -->
        <v-alert v-if="!canWrite" type="info" variant="tonal" density="compact" class="mb-4">
          {{ $t('pages.customFields.readOnlySession') }}
        </v-alert>

        <v-row dense>
          <v-col cols="12" md="6">
            <v-select
              v-model="fieldType"
              :items="props.types.map(t => ({ value: t.key, title: $t(`pages.customFields.types.${t.key}`) }))"
              :label="$t('pages.customFields.fieldType')"
              :error-messages="fieldErrors.field_type"
              :disabled="isEditing"
              variant="outlined"
              density="comfortable"
            />
          </v-col>

          <v-col cols="12" md="6">
            <v-switch
              v-model="isFilterable"
              :disabled="isEditing || !selectedType?.can_filter"
              :label="$t('pages.customFields.filterable')"
              :error-messages="fieldErrors.is_filterable"
              color="primary"
              density="compact"
              hide-details
            />
            <!--
              Not a display toggle. This is what decides whether the column is
              an indexed VARCHAR or an off-page TEXT, and it cannot be changed
              afterwards without rewriting the table.
            -->
            <span class="text-caption text-medium-emphasis">
              {{ $t('pages.customFields.filterableHint') }}
            </span>
          </v-col>
        </v-row>

        <!--
          Disabled rather than hidden. A control that disappears reads as a bug
          and teaches nothing; one that is greyed out with a reason teaches the
          constraint — that these two decide the column's shape, and changing
          either is a rebuild of a table holding the tenant's data.
        -->
        <v-alert v-if="isEditing" type="info" variant="tonal" density="compact" class="mt-2">
          {{ $t('pages.customFields.structureLocked') }}
        </v-alert>

        <!-- One tab per language the tenant offers, plus any this field was
             already named in. An empty tab is an affordance, not an error —
             the same rule the template editor's locale tabs already follow. -->
        <v-tabs v-model="activeLocale" density="compact" class="mt-4">
          <v-tab v-for="locale in labelLocales" :key="locale" :value="locale">
            <v-icon
              v-if="locale === props.defaultLocale"
              icon="mdi-star"
              size="12"
              class="mr-1 text-medium-emphasis"
            />
            {{ locale.toUpperCase() }}
            <v-icon v-if="labels[locale]?.label" icon="mdi-check" size="12" class="ml-1" />
            <!-- Written before the workspace stopped offering this language.
                 Kept, editable, and never silently dropped on save. -->
            <v-icon
              v-if="isRetiredLocale(locale)"
              icon="mdi-translate-off"
              size="12"
              class="ml-1 text-medium-emphasis"
            />
          </v-tab>
        </v-tabs>

        <v-window v-model="activeLocale" class="mt-3">
          <v-window-item v-for="locale in labelLocales" :key="locale" :value="locale">
            <v-alert
              v-if="isRetiredLocale(locale)"
              type="info"
              variant="tonal"
              density="compact"
              class="mb-3"
            >
              {{ $t('pages.customFields.retiredLocale') }}
            </v-alert>

            <v-text-field
              v-if="labels[locale]"
              v-model="labels[locale].label"
              :label="$t('pages.customFields.label')"
              :error-messages="fieldErrors[`labels.${locale}.label`]"
              maxlength="120"
              counter
              variant="outlined"
              density="comfortable"
            />
            <v-text-field
              v-if="labels[locale]"
              v-model="labels[locale].help_text"
              :label="$t('pages.customFields.helpText')"
              maxlength="255"
              variant="outlined"
              density="comfortable"
            />
          </v-window-item>
        </v-window>

        <v-row dense class="mt-2">
          <v-col cols="12" md="6">
            <v-select
              v-model="slot"
              :items="slotOptions"
              :label="$t('pages.customFields.slot')"
              :error-messages="fieldErrors.slot"
              clearable
              variant="outlined"
              density="comfortable"
            />
          </v-col>
          <v-col cols="12" md="6">
            <v-select
              v-model="section"
              :items="sectionOptions"
              :label="$t('pages.customFields.section')"
              :error-messages="fieldErrors.section"
              clearable
              variant="outlined"
              density="comfortable"
            />
          </v-col>

          <v-col cols="12" md="4">
            <v-text-field
              v-model="icon"
              :label="$t('pages.customFields.icon')"
              placeholder="mdi-file-document"
              variant="outlined"
              density="comfortable"
            />
          </v-col>
          <v-col cols="12" md="4">
            <v-text-field
              v-model="colour"
              :label="$t('pages.customFields.colour')"
              :error-messages="fieldErrors.colour"
              placeholder="#185FA5"
              variant="outlined"
              density="comfortable"
            />
          </v-col>
          <v-col cols="12" md="4">
            <!-- Both colours are stored, because the server does not know
                 whether the reader is in light or dark mode. -->
            <v-text-field
              v-model="colourDark"
              :label="$t('pages.customFields.colourDark')"
              :error-messages="fieldErrors.colour_dark"
              placeholder="#7EB6E8"
              variant="outlined"
              density="comfortable"
            />
          </v-col>
        </v-row>


        <!--
          The tenant's own choices. Without this the `select` type was
          unusable: it could be created, it took a real column and an index
          slot, and its dropdown was permanently empty because nothing in the
          product could put a choice in it.

          The label is edited per language, following the tab above — the same
          tab the field's own name uses, so there is one language selector on
          this dialog rather than two.
        -->
        <template v-if="fieldType === 'select'">
          <v-divider class="my-3" />

          <div class="d-flex align-center justify-space-between mb-2">
            <div class="text-subtitle-2">{{ $t('pages.customFields.options') }}</div>
            <v-btn size="small" variant="text" prepend-icon="mdi-plus" @click="addOption">
              {{ $t('pages.customFields.addOption') }}
            </v-btn>
          </div>

          <v-alert
            v-if="options.length === 0"
            type="info"
            variant="tonal"
            density="compact"
            class="mb-2"
          >
            {{ $t('pages.customFields.optionsEmpty') }}
          </v-alert>

          <v-row v-for="(option, index) in options" :key="index" dense class="align-center">
            <v-col cols="12" md="7">
              <v-text-field
                v-model="option.labels[activeLocale]"
                :label="$t('pages.customFields.optionLabel', { locale: activeLocale.toUpperCase() })"
                :error-messages="fieldErrors[`items.options.${index}.key`]"
                maxlength="120"
                variant="outlined"
                density="compact"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="10" md="4">
              <!--
                Frozen once saved. Every row that already chose this option
                holds the KEY, so a handle that moves would silently change
                what those rows say — the same rule the agenda vocabulary's
                slug follows. A new option's key is derived from its first
                label on save, so nobody has to invent one.
              -->
              <v-text-field
                v-model="option.key"
                :label="$t('pages.customFields.optionKey')"
                :placeholder="$t('pages.customFields.optionKeyAuto')"
                :readonly="option.saved"
                :hint="option.saved ? $t('pages.customFields.optionKeyFrozen') : undefined"
                persistent-hint
                variant="outlined"
                density="compact"
                hide-details="auto"
              />
            </v-col>
            <v-col cols="2" md="1" class="text-right">
              <v-btn icon="mdi-close" size="small" variant="text" @click="removeOption(index)" />
            </v-col>
          </v-row>

          <p v-if="options.some(o => o.saved)" class="text-caption text-medium-emphasis mt-2">
            {{ $t('pages.customFields.optionsRemovalNote') }}
          </p>
        </template>

        <v-divider class="my-3" />

        <!--
          Sets of roles, not a threshold. This product's roles are flat — no
          rank, no ordering — and an admin holds several at once, so "hidden
          for everyone below X" has nothing to compare against.

          Resolution is deny-wins: holding one role that hides the field hides
          it, whatever else the person holds.
        -->
        <div class="text-subtitle-2 mb-2">{{ $t('pages.customFields.roleRules') }}</div>

        <v-row dense>
          <v-col v-for="rule in (['hidden', 'readonly', 'required'] as const)" :key="rule" cols="12" md="4">
            <v-select
              v-model="roleRules[rule]"
              :items="props.roles.map(r => ({ value: r.id, title: r.name }))"
              :label="$t(`pages.customFields.rules.${rule}`)"
              multiple
              chips
              closable-chips
              variant="outlined"
              density="comfortable"
            />
          </v-col>
        </v-row>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn variant="text" @click="emit('update:modelValue', false)">
          {{ $t('common.actions.cancel') }}
        </v-btn>
        <v-btn color="primary" :loading="props.saving" :disabled="!canSubmit" @click="submit">
          {{ $t('common.actions.save') }}
        </v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
