<script setup lang="ts">
import { ref } from 'vue';
import { getApiConfig } from '~/config/api';
import { appendTenantQueryParam, tenantLoginPath } from '~/utils/tenant';

// Back to THIS tenant's login, with the tenant kept in the address.
const loginPath = tenantLoginPath();

definePageMeta({ layout: 'blank' });

const { t } = useI18n();
const email = ref('');
const loading = ref(false);
const sent = ref(false);
const error = ref('');

const submit = async () => {
  if (!email.value) return;
  loading.value = true;
  error.value = '';
  try {
    const { publicBaseURL, tenantQueryParam } = getApiConfig();
    const url = appendTenantQueryParam(`${publicBaseURL}/forgot-password`, tenantQueryParam);
    const res = await $fetch(url, {
      method: 'POST',
      headers: { 'Accept': 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.value }),
    }) as any;
    if (res.message) sent.value = true;
  } catch (err: any) {
    error.value = err?.data?.message ?? t('auth.forgotPassword.errorDefault');
  } finally {
    loading.value = false;
  }
};
</script>

<template>
  <div class="authentication">
    <v-container fluid class="pa-3">
      <v-row class="h-100vh d-flex justify-center align-center">
        <v-col cols="12" class="d-flex align-center">
          <div class="boxed-auth-wrap">
            <v-card rounded="lg" elevation="2" class="px-sm-1 px-0 mx-auto index-2" max-width="450">
              <v-card-item class="pa-sm-8">
                <div class="d-flex justify-center mb-5">
                  <LayoutFullLogoDark />
                </div>
                <div class="text-center mb-6">
                  <v-icon size="40" color="primary" class="mb-2">mdi-lock-reset</v-icon>
                  <h1 class="text-h5 font-weight-bold">{{ t('auth.forgotPassword.title') }}</h1>
                  <p class="text-body-2 text-medium-emphasis mt-1">
                    {{ t('auth.forgotPassword.description') }}
                  </p>
                </div>

                <div v-if="sent">
                  <v-alert type="success" variant="tonal" class="mb-4">
                    {{ t('auth.forgotPassword.successMessage') }}
                  </v-alert>
                  <v-btn block variant="text" :to="loginPath">{{ t('auth.forgotPassword.backToLogin') }}</v-btn>
                </div>

                <v-form v-else @submit.prevent="submit">
                  <v-alert v-if="error" type="error" variant="tonal" class="mb-4" density="compact">
                    {{ error }}
                  </v-alert>

                  <v-text-field
                    v-model="email"
                    :label="t('auth.forgotPassword.emailLabel')"
                    type="email"
                    prepend-inner-icon="mdi-email-outline"
                    autocomplete="email"
                    class="mb-4"
                    :disabled="loading"
                  />

                  <v-btn
                    type="submit"
                    color="primary"
                    block
                    size="large"
                    :loading="loading"
                    :disabled="!email || loading"
                  >
                    {{ t('auth.forgotPassword.sendButton') }}
                  </v-btn>

                  <div class="text-center mt-4">
                    <v-btn variant="text" size="small" :to="loginPath">{{ t('auth.forgotPassword.backToLogin') }}</v-btn>
                  </div>
                </v-form>
              </v-card-item>
            </v-card>
          </div>
        </v-col>
      </v-row>
    </v-container>
  </div>
</template>
