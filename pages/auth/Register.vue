<script setup lang="ts">
import { tenantLoginPath } from '~/utils/tenant';

// Back to THIS tenant's login, with the tenant kept in the address.
const loginPath = tenantLoginPath();
/*-For Set Blank Layout-*/
definePageMeta({
  layout: "blank",
});

const { t } = useI18n();
</script>
<template>
    <div class="authentication">
        <v-container fluid class="pa-3">
            <v-row class="h-100vh d-flex justify-center align-center">
                <v-col cols="12" class="d-flex align-center">
                    <div class="boxed-auth-wrap">
                        <v-card rounded="lg" elevation="2" class="px-sm-1 px-0  mx-auto index-2" max-width="450">
                            <v-card-item class="pa-sm-8">
                                <div class="d-flex justify-center mb-5">
                                    <LayoutFullLogoDark />
                                </div>
                                <AuthRegisterForm />
                                <h6 class="text-subtitle-1  text-grey100 d-flex justify-center align-center mt-3">
                                    {{ t('auth.register.alreadyHaveAccount') }}
                                    <v-btn variant="plain" :to="loginPath"
                                        class="text-primary text-body-1 opacity-1 font-weight-medium pl-2">{{ t('auth.register.signIn') }}</v-btn>
                                </h6>
                            </v-card-item>
                        </v-card>
                    </div>
                </v-col>
            </v-row>
        </v-container>
    </div></template>
