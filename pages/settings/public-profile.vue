<script setup lang="ts">
import { PUBLIC_PROFILE_LIMITS } from '~/types/portal';
import { formatDateTime } from '~/utils/crm';

/**
 * Settings > Public profile (root docs/29 §5.6): how this business appears
 * in the customer platform's directory. Saving publishes it; unlisting and
 * saving takes it out. Logo and colour are the tenant's branding, edited in
 * Settings > General. The help corpus (backend resources/help/en/portal.md)
 * names this screen and its "Listed in the directory" switch.
 */
definePageMeta({ middleware: ['auth', 'permissions'] });

const { t, te, locale } = useI18n();
const notification = useNotification();
const { hasPermission } = usePermissions();
const { profile, loading, saving, error, load, save } = usePublicProfile();

const canEdit = computed(() => hasPermission('setting-update'));

const form = reactive({ listed: false, name: '', kind: '', description: '', city: '' });

/**
 * A suggested kind is stored as its key (`corporate_events`) and shown in the
 * reader's language; anything else typed is stored as typed.
 */
const kindTitle = (key: string): string => (te(`portal.profile.kinds.${key}`) ? t(`portal.profile.kinds.${key}`) : key);
const kindItems = computed(() => (profile.value?.kind_suggestions ?? []).map(kindTitle));
const kindKey = (text: string): string => {
  const typed = text.trim();
  const match = (profile.value?.kind_suggestions ?? []).find(key => key === typed || kindTitle(key).toLowerCase() === typed.toLowerCase());
  return match ?? typed;
};

watch(profile, (p) => {
  if (!p) return;
  Object.assign(form, {
    listed: p.listed,
    name: p.name ?? '',
    kind: p.kind ? kindTitle(p.kind) : '',
    description: p.description ?? '',
    city: p.city ?? '',
  });
});

const max = PUBLIC_PROFILE_LIMITS;
const tooLong = (value: string, limit: number) => value.length > limit;
const valid = computed(() => form.name.trim() !== ''
  && !tooLong(form.name, max.name) && !tooLong(form.kind ?? '', max.kind)
  && !tooLong(form.description, max.description) && !tooLong(form.city, max.city));

const submit = async () => {
  if (!valid.value || !canEdit.value) return;
  const ok = await save({
    listed: form.listed,
    name: form.name,
    kind: kindKey(form.kind ?? ''),
    description: form.description,
    city: form.city,
  });
  if (ok) notification.success(form.listed ? t('portal.profile.published') : t('portal.profile.unlisted'));
};

onMounted(load);
</script>

<template>
  <div class="pb-16">
    <div class="mb-4">
      <h1 class="text-h4 font-weight-bold">{{ t('portal.profile.title') }}</h1>
      <p class="text-body-1 text-medium-emphasis mb-0">{{ t('portal.profile.subtitle') }}</p>
    </div>

    <v-progress-linear v-if="loading && !profile" indeterminate />
    <v-alert v-if="error" type="error" variant="tonal" class="mb-4" closable data-testid="profile-error" @click:close="error = null">{{ error }}</v-alert>

    <v-row v-if="profile">
      <v-col cols="12" md="7">
        <v-card elevation="0" border>
          <v-card-text>
            <v-switch
              v-model="form.listed"
              :label="t('portal.profile.listed')"
              :hint="t('portal.profile.listedHint')"
              persistent-hint
              color="primary"
              inset
              class="mb-4"
              :disabled="!canEdit"
              data-testid="profile-listed"
            />
            <v-text-field
              v-model="form.name"
              :label="t('portal.profile.name')"
              :counter="max.name"
              :rules="[(v: string) => !!v?.trim() || t('portal.profile.nameRequired')]"
              variant="outlined"
              density="compact"
              :disabled="!canEdit"
              data-testid="profile-name"
            />
            <v-combobox
              v-model="form.kind"
              :items="kindItems"
              :label="t('portal.profile.kind')"
              :hint="t('portal.profile.kindHint')"
              persistent-hint
              :counter="max.kind"
              variant="outlined"
              density="compact"
              clearable
              class="mb-2"
              :disabled="!canEdit"
              data-testid="profile-kind"
            />
            <v-textarea
              v-model="form.description"
              :label="t('portal.profile.description')"
              :counter="max.description"
              rows="4"
              auto-grow
              variant="outlined"
              density="compact"
              :disabled="!canEdit"
              data-testid="profile-description"
            />
            <v-text-field
              v-model="form.city"
              :label="t('portal.profile.city')"
              :counter="max.city"
              variant="outlined"
              density="compact"
              :disabled="!canEdit"
              data-testid="profile-city"
            />
          </v-card-text>
          <v-card-actions v-if="canEdit">
            <span class="text-caption text-medium-emphasis ml-2" data-testid="profile-published" :data-published="profile.published_at ? 'yes' : 'no'">
              {{ profile.published_at ? t('portal.profile.publishedAt', { date: formatDateTime(profile.published_at, locale) }) : t('portal.profile.neverPublished') }}
            </span>
            <v-spacer />
            <v-btn color="primary" variant="flat" :loading="saving" :disabled="!valid" data-testid="profile-save" @click="submit">
              {{ form.listed ? t('portal.profile.publish') : t('common.actions.save') }}
            </v-btn>
          </v-card-actions>
          <v-card-text v-else class="pt-0 text-caption text-medium-emphasis" data-testid="profile-published" :data-published="profile.published_at ? 'yes' : 'no'">
            {{ profile.published_at ? t('portal.profile.publishedAt', { date: formatDateTime(profile.published_at, locale) }) : t('portal.profile.neverPublished') }}
          </v-card-text>
        </v-card>
      </v-col>

      <v-col cols="12" md="5">
        <v-card elevation="0" border>
          <v-card-title class="text-subtitle-1">{{ t('portal.profile.branding') }}</v-card-title>
          <v-card-text>
            <div class="d-flex align-center ga-4 mb-3">
              <v-avatar size="64" rounded="lg" :color="profile.logo_url ? undefined : 'grey-lighten-3'" data-testid="profile-logo">
                <v-img v-if="profile.logo_url" :src="profile.logo_url" :alt="form.name" cover />
                <v-icon v-else>mdi-image-off-outline</v-icon>
              </v-avatar>
              <div>
                <div class="d-flex align-center ga-2">
                  <span class="profile-colour" :style="{ background: profile.primary_color ?? 'transparent' }" />
                  <span class="text-body-2">{{ profile.primary_color ?? t('portal.profile.noColour') }}</span>
                </div>
                <div v-if="!profile.logo_url" class="text-caption text-medium-emphasis mt-1">{{ t('portal.profile.noLogo') }}</div>
              </div>
            </div>
            <p class="text-caption text-medium-emphasis mb-2">{{ t('portal.profile.brandingHint') }}</p>
            <v-btn size="small" variant="tonal" prepend-icon="mdi-palette-outline" to="/settings">{{ t('portal.profile.editBranding') }}</v-btn>
          </v-card-text>
        </v-card>
      </v-col>
    </v-row>
  </div>
</template>

<style scoped>
.profile-colour {
  display: inline-block;
  width: 20px;
  height: 20px;
  border-radius: 4px;
  border: 1px solid rgba(15, 23, 42, 0.25);
}
</style>
