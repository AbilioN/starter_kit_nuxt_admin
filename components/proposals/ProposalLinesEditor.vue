<script setup lang="ts">
import type { Menu } from '~/types/menus';
import type { PlanElementType, Resource } from '~/types/plans';
import { PROPOSAL_LIMITS, type ProposalLine, type ProposalLineKind } from '~/types/proposals';
import { formatMoney } from '~/utils/crm';
import { centsToAmount } from '~/utils/payments';
import { lineQuantity, lineTotalCents, newLine } from '~/utils/proposals';

/**
 * A proposal's lines (root docs/32 §7.2), edited in place: add a space, a
 * menu (its price per person × the estimated guests), an extra from the
 * catalogue, a custom line or a discount; change quantities and prices;
 * drag to reorder. A per-guest line's quantity is the estimated guests and
 * follows them.
 */
const props = defineProps<{
  lines: ProposalLine[];
  guests: number | null;
  currency: string;
  disabled: boolean;
  resources: Resource[];
  menus: Menu[];
  /** Catalogue types with a price. */
  extras: PlanElementType[];
  /** The proposal's own space and dates, offered first when adding a space. */
  space: { id: string | null; dates: string };
  /** Messages by line: `<i>.description`, `<i>.quantity`, `<i>.unit_price`. */
  errors: Record<string, string>;
}>();

const { t, locale } = useI18n();

const money = (cents: number) => formatMoney(centsToAmount(cents), props.currency, locale.value);

/* ── stable keys for lines without an id ─────────────────────────────── */

const keys = new WeakMap<object, string>();
let next = 0;
const keyOf = (line: object) => {
  if (!keys.has(line)) keys.set(line, `line-${next++}`);
  return keys.get(line)!;
};

/* ── adding ──────────────────────────────────────────────────────────── */

const picking = ref<ProposalLineKind | null>(null);
const picked = ref<string | null>(null);

const pickerItems = computed(() => {
  if (picking.value === 'space') return props.resources.map(r => ({ value: r.id, title: r.name }));
  if (picking.value === 'menu') {
    return props.menus.map(m => ({
      value: m.id,
      title: m.price_per_person ? `${m.name} · ${t('proposals.lines.perPerson', { price: formatMoney(m.price_per_person, props.currency, locale.value) })}` : m.name,
    }));
  }
  if (picking.value === 'extra') {
    return props.extras.map(x => ({ value: x.key, title: `${x.label} · ${formatMoney(x.unit_price, props.currency, locale.value)}` }));
  }
  return [];
});

const add = (kind: ProposalLineKind) => {
  if (kind === 'custom') {
    props.lines.push(newLine('custom'));
    return;
  }
  if (kind === 'discount') {
    props.lines.push(newLine('discount', { description: t('proposals.lines.discountDefault') }));
    return;
  }
  picking.value = kind;
  picked.value = kind === 'space' ? props.space.id : null;
};

const confirmPick = () => {
  const kind = picking.value;
  const ref = picked.value;
  if (!kind || !ref) return;
  if (kind === 'space') {
    const space = props.resources.find(r => r.id === ref);
    const description = [space?.name ?? '', ref === props.space.id ? props.space.dates : ''].filter(Boolean).join(' · ');
    props.lines.push(newLine('space', { ref, description }));
  } else if (kind === 'menu') {
    const menu = props.menus.find(m => m.id === ref);
    props.lines.push(newLine('menu', { ref, description: menu?.name ?? '', per_guest: true, unit_price: menu?.price_per_person ?? '' }));
  } else if (kind === 'extra') {
    const extra = props.extras.find(x => x.key === ref);
    props.lines.push(newLine('extra', { ref, description: extra?.label ?? '', unit_price: extra?.unit_price ?? '' }));
  }
  picking.value = null;
};

const remove = (i: number) => props.lines.splice(i, 1);

/* ── reorder by drag ─────────────────────────────────────────────────── */

const dragFrom = ref<number | null>(null);

const drop = (to: number) => {
  const from = dragFrom.value;
  dragFrom.value = null;
  if (from === null || from === to) return;
  const [moved] = props.lines.splice(from, 1);
  props.lines.splice(to, 0, moved);
};

const kindIcon: Record<ProposalLineKind, string> = {
  space: 'mdi-floor-plan',
  menu: 'mdi-silverware-fork-knife',
  extra: 'mdi-sofa-outline',
  custom: 'mdi-text-box-outline',
  discount: 'mdi-sale-outline',
};

const tid = (i: number, suffix = '') => `line-${i}${suffix ? `-${suffix}` : ''}`;
</script>

<template>
  <div data-testid="proposal-lines">
    <div
      v-for="(line, i) in lines"
      :key="line.id ?? keyOf(line)"
      class="proposal-line py-2"
      :class="{ 'proposal-line--dragging': dragFrom === i, 'proposal-line--discount': line.kind === 'discount' }"
      :data-testid="tid(i)"
      :data-kind="line.kind"
      @dragover.prevent
      @drop.prevent="drop(i)"
    >
      <div class="d-flex align-start ga-2">
        <v-icon
          v-if="!disabled"
          class="proposal-line__handle mt-2"
          draggable="true"
          :title="t('proposals.lines.dragHint')"
          :data-testid="tid(i, 'drag')"
          @dragstart="dragFrom = i"
          @dragend="dragFrom = null"
        >mdi-drag-vertical</v-icon>
        <v-icon class="mt-2" size="small" :title="t(`proposals.lines.kinds.${line.kind}`)">{{ kindIcon[line.kind] }}</v-icon>
        <v-text-field
          v-model="line.description"
          :label="t(`proposals.lines.kinds.${line.kind}`)"
          :counter="PROPOSAL_LIMITS.description"
          :error-messages="errors[`${i}.description`]"
          variant="outlined"
          density="compact"
          :disabled="disabled"
          :data-testid="tid(i, 'description')"
        />
        <template v-if="line.kind !== 'discount'">
          <v-text-field
            :model-value="lineQuantity(line, guests)"
            :label="t('proposals.lines.quantity')"
            :error-messages="errors[`${i}.quantity`]"
            :disabled="disabled || line.per_guest"
            type="number"
            min="0"
            step="0.5"
            variant="outlined"
            density="compact"
            style="max-width: 100px"
            :data-testid="tid(i, 'quantity')"
            @update:model-value="(v: string) => (line.quantity = v)"
          />
          <v-btn
            v-if="line.kind !== 'space'"
            :icon="line.per_guest ? 'mdi-account-multiple' : 'mdi-account-multiple-outline'"
            size="small"
            variant="text"
            :color="line.per_guest ? 'primary' : undefined"
            :disabled="disabled"
            :title="t('proposals.lines.perGuestHint')"
            :data-testid="tid(i, 'per-guest')"
            :data-on="line.per_guest ? 'true' : 'false'"
            class="mt-1"
            @click="line.per_guest = !line.per_guest"
          />
        </template>
        <v-text-field
          v-model="line.unit_price"
          :label="line.kind === 'discount' ? t('proposals.lines.discountAmount') : t('proposals.lines.unitPrice')"
          :error-messages="errors[`${i}.unit_price`]"
          :suffix="currency"
          inputmode="decimal"
          variant="outlined"
          density="compact"
          style="max-width: 150px"
          :disabled="disabled"
          :data-testid="tid(i, 'price')"
        />
        <div class="text-body-2 font-weight-medium text-right mt-2 text-no-wrap" style="min-width: 96px" :data-testid="tid(i, 'total')">
          {{ money(lineTotalCents(line, guests)) }}
        </div>
        <v-btn v-if="!disabled" icon="mdi-close" size="small" variant="text" color="error" class="mt-1" :title="t('proposals.lines.remove')" :data-testid="tid(i, 'remove')" @click="remove(i)" />
      </div>
      <div v-if="line.per_guest" class="text-caption text-medium-emphasis ml-14">{{ t('proposals.lines.perGuestNote', { n: guests ?? 0 }) }}</div>
    </div>

    <p v-if="!lines.length" class="text-body-2 text-medium-emphasis">{{ t('proposals.lines.none') }}</p>

    <div v-if="!disabled" class="d-flex flex-wrap ga-2 mt-2">
      <v-btn size="small" variant="tonal" prepend-icon="mdi-floor-plan" data-testid="line-add-space" @click="add('space')">{{ t('proposals.lines.addSpace') }}</v-btn>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-silverware-fork-knife" data-testid="line-add-menu" @click="add('menu')">{{ t('proposals.lines.addMenu') }}</v-btn>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-sofa-outline" data-testid="line-add-extra" @click="add('extra')">{{ t('proposals.lines.addExtra') }}</v-btn>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-text-box-outline" data-testid="line-add-custom" @click="add('custom')">{{ t('proposals.lines.addCustom') }}</v-btn>
      <v-btn size="small" variant="tonal" prepend-icon="mdi-sale-outline" data-testid="line-add-discount" @click="add('discount')">{{ t('proposals.lines.addDiscount') }}</v-btn>
    </div>

    <v-dialog :model-value="!!picking" max-width="460" @update:model-value="(v: boolean) => { if (!v) picking = null; }">
      <v-card v-if="picking" data-testid="line-picker">
        <v-card-title>{{ t(`proposals.lines.pick.${picking}`) }}</v-card-title>
        <v-card-text>
          <v-autocomplete
            v-model="picked"
            :items="pickerItems"
            :label="t(`proposals.lines.kinds.${picking}`)"
            :no-data-text="t(`proposals.lines.pick.${picking}None`)"
            variant="outlined"
            density="compact"
            hide-details
            autofocus
            data-testid="line-picker-select"
          />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" @click="picking = null">{{ t('common.actions.cancel') }}</v-btn>
          <v-btn color="primary" variant="flat" :disabled="!picked" data-testid="line-picker-add" @click="confirmPick">{{ t('proposals.lines.add') }}</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<style scoped>
.proposal-line + .proposal-line {
  border-top: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.proposal-line--dragging {
  opacity: 0.4;
}
.proposal-line--discount :deep(input) {
  color: rgb(var(--v-theme-error));
}
.proposal-line__handle {
  cursor: grab;
}
</style>
