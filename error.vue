<script setup lang="ts">
import type { NuxtError } from '#app';

definePageMeta({
  layout: "blank",
});

const props = defineProps<{ error: NuxtError }>();
const { t } = useI18n();

// The permissions middleware throws a 403 for a screen the person's role does
// not allow. Telling them the page "could not be found" sent them looking for
// a broken link instead of asking for access.
const forbidden = computed(() => props.error?.statusCode === 403);
</script>
<template>
    <div class="d-flex justify-center align-center text-center h-100">
        <div>
            <img src="/images/backgrounds/errorimg.svg" width="500" :alt="String(error?.statusCode ?? 404)" />
            <h1 class="text-h1 pt-3">{{ forbidden ? t('errorPage.forbiddenTitle') : t('errorPage.notFoundTitle') }}</h1>
            <h4 class="text-h4 my-8">{{ forbidden ? t('errorPage.forbidden') : t('errorPage.notFound') }}</h4>
            <v-btn rounded="pill" color="primary" class="mb-4" to="/">{{ t('errorPage.backHome') }}</v-btn>
        </div>
    </div>
</template>
