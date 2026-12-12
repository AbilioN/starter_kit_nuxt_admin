<script setup lang="ts">
import type { MenuSheet, SheetNote, SheetPlate } from '~/types/menus';
import { formatEventDates } from '~/utils/events';

/**
 * The kitchen and service sheet (root docs/30 §4.9): plates per table, and
 * every guest with an allergy note or a diet tag. Allergy notes are health
 * data: the sheet is shown and printed, never exported or stored.
 *
 * Printing uses the browser. The print stylesheet below shows only
 * `.kitchen-sheet`, so the page around it (menu, tabs, dialogs) stays off
 * the paper.
 */
defineProps<{ sheet: MenuSheet }>();

const { t, locale } = useI18n();

const tags = (note: SheetNote) => note.tags.map(tag => (tag in TAG_KEYS ? t(TAG_KEYS[tag]) : tag)).join(', ');

const TAG_KEYS: Record<string, string> = {
  child: 'events.tags.child',
  vegetarian: 'events.tags.vegetarian',
  vegan: 'events.tags.vegan',
  accessible_seat: 'events.tags.accessible_seat',
  high_chair: 'events.tags.high_chair',
};

const plateLine = (plate: SheetPlate) => `${plate.count} × ${plate.name}`;
</script>

<template>
  <div class="kitchen-sheet" data-testid="kitchen-sheet">
    <header class="kitchen-sheet__head">
      <h2 class="text-h5 mb-1">{{ t('menus.sheet.title') }} — {{ sheet.event.title || t('events.untitled') }}</h2>
      <div class="text-body-2">
        {{ formatEventDates(sheet.event.starts_at, sheet.event.starts_at, locale) }}
        <span v-if="sheet.event.resource"> · {{ sheet.event.resource }}</span>
        <span v-if="sheet.menus.length"> · {{ sheet.menus.map(m => m.for_children ? `${m.name} (${t('menus.fields.forChildren')})` : m.name).join(', ') }}</span>
      </div>
    </header>

    <section class="kitchen-sheet__totals">
      <h3 class="text-subtitle-1 font-weight-bold">{{ t('menus.sheet.totals') }}</h3>
      <table class="kitchen-sheet__table">
        <tbody>
          <tr v-for="plate in sheet.plates" :key="`${plate.menu_id}-${plate.group_id}-${plate.option_id}`" data-testid="sheet-plate">
            <td class="kitchen-sheet__count">{{ plate.count }}</td>
            <td>{{ plate.name }}</td>
          </tr>
          <tr v-if="!sheet.plates.length"><td colspan="2" class="text-medium-emphasis">{{ t('menus.sheet.noPlates') }}</td></tr>
        </tbody>
      </table>
    </section>

    <section class="kitchen-sheet__tables">
      <article v-for="table in sheet.tables" :key="table.label" class="kitchen-sheet__card" :data-testid="`sheet-table-${table.label}`">
        <h3 class="text-subtitle-1 font-weight-bold mb-1">
          {{ t('menus.sheet.table', { label: table.label }) }}
          <span class="text-body-2 font-weight-regular">
            · {{ t('menus.sheet.guests', { n: table.guests }, table.guests) }}<template v-if="table.children"> · {{ t('menus.sheet.children', { n: table.children }, table.children) }}</template>
          </span>
        </h3>
        <ul class="kitchen-sheet__plates">
          <li v-for="plate in table.plates" :key="plate.option_id" data-testid="sheet-table-plate">{{ plateLine(plate) }}</li>
        </ul>
        <ul v-if="table.notes.length" class="kitchen-sheet__notes">
          <li v-for="(note, i) in table.notes" :key="i">
            <strong>{{ note.guest_name }}</strong><template v-if="note.allergy_note"> — {{ note.allergy_note }}</template><template v-if="note.tags.length"> ({{ tags(note) }})</template>
          </li>
        </ul>
      </article>

      <article v-if="sheet.unseated.guests" class="kitchen-sheet__card" data-testid="sheet-unseated">
        <h3 class="text-subtitle-1 font-weight-bold mb-1">
          {{ t('menus.sheet.unseated') }}
          <span class="text-body-2 font-weight-regular">· {{ t('menus.sheet.guests', { n: sheet.unseated.guests }, sheet.unseated.guests) }}</span>
        </h3>
        <ul class="kitchen-sheet__plates">
          <li v-for="plate in sheet.unseated.plates" :key="plate.option_id">{{ plateLine(plate) }}</li>
        </ul>
        <ul v-if="sheet.unseated.notes.length" class="kitchen-sheet__notes">
          <li v-for="(note, i) in sheet.unseated.notes" :key="i">
            <strong>{{ note.guest_name }}</strong><template v-if="note.allergy_note"> — {{ note.allergy_note }}</template><template v-if="note.tags.length"> ({{ tags(note) }})</template>
          </li>
        </ul>
      </article>

      <p v-if="!sheet.tables.length && !sheet.unseated.guests" class="text-body-2 text-medium-emphasis">{{ t('menus.sheet.noGuests') }}</p>
    </section>

    <p class="kitchen-sheet__foot text-caption text-medium-emphasis">{{ t('menus.sheet.healthNote') }}</p>
  </div>
</template>

<style scoped>
.kitchen-sheet__head { margin-bottom: 16px; }
.kitchen-sheet__totals { margin-bottom: 16px; }
.kitchen-sheet__table { border-collapse: collapse; }
.kitchen-sheet__table td { padding: 2px 12px 2px 0; }
.kitchen-sheet__count { font-weight: 700; text-align: right; min-width: 40px; }
.kitchen-sheet__tables {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}
.kitchen-sheet__card {
  border: 1px solid rgba(15, 23, 42, 0.2);
  border-radius: 8px;
  padding: 10px 12px;
  break-inside: avoid;
}
.kitchen-sheet__plates, .kitchen-sheet__notes { margin: 0; padding-left: 18px; }
.kitchen-sheet__notes { margin-top: 6px; color: #B45309; }
.kitchen-sheet__foot { margin-top: 16px; }
</style>

<!-- Unscoped: printing hides the whole page except the sheet, wherever the dialog put it. -->
<style>
@media print {
  body * { visibility: hidden !important; }
  .kitchen-sheet, .kitchen-sheet * { visibility: visible !important; }
  .kitchen-sheet {
    position: absolute !important;
    inset: 0 auto auto 0 !important;
    width: 100% !important;
    padding: 0 !important;
    color: #000 !important;
    background: #fff !important;
  }
  .kitchen-sheet__notes { color: #000 !important; }
  .v-overlay__scrim { display: none !important; }
}
</style>
