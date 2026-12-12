import VueKonva from 'vue-konva';

/**
 * The floor-plan canvas (root docs/28 §8). Registered with a `Konva` prefix —
 * `<konva-stage>`, `<konva-rect>` — because the library's default `v-`
 * prefix collides with Vuetify's components (`VLabel` exists in both).
 */
export default defineNuxtPlugin((nuxtApp) => {
  nuxtApp.vueApp.use(VueKonva, { prefix: 'Konva' });
});
