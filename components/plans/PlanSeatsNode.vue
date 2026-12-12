<script setup lang="ts">
import type { KonvaEventObject } from 'konva/lib/Node';
import type { PlanElement, PlanSeat, SeatState } from '~/types/plans';
import { SEAT_RADIUS } from '~/utils/plans/seats';

/**
 * An element's seats, drawn in the seating layer above all furniture
 * (root docs/28 §4.2). The group follows the element's centre and rotation;
 * the seats' own positions are relative to it. Labels are counter-rotated
 * so "C12" reads upright on a rotated row.
 */
const props = defineProps<{
  element: PlanElement;
  states?: Record<string, SeatState>;
  chairColors?: Record<string, string>;
  showLabels?: boolean;
  interactive?: boolean;
}>();

const emit = defineEmits<{
  'seat-click': [seatId: string, elementId: string, e: KonvaEventObject<MouseEvent>];
}>();

const STATE_FILL: Record<SeatState, string> = {
  free: '#FFFFFF',
  selected: '#2563EB',
  assigned: '#16A34A',
  sold: '#DC2626',
  held: '#F59E0B',
};

const group = computed(() => ({
  x: props.element.x,
  y: props.element.y,
  rotation: props.element.rotation || 0,
  listening: !!props.interactive,
}));

const fillOf = (seat: PlanSeat): string => {
  const state = props.states?.[seat.id];
  if (state) return STATE_FILL[state];
  return (seat.chair && props.chairColors?.[seat.chair]) || '#FFFFFF';
};

const seatConfig = (seat: PlanSeat) => ({
  name: 'plan-seat',
  // Not Konva's `id`, which a selector would parse: a plain attribute that
  // the browser tests (window.Konva.stages) find a seat by.
  seatId: seat.id,
  x: seat.x,
  y: seat.y,
  radius: SEAT_RADIUS,
  fill: fillOf(seat),
  stroke: '#64748B',
  strokeWidth: 2,
});

const labelConfig = (seat: PlanSeat) => {
  const state = props.states?.[seat.id];
  return {
    x: seat.x,
    y: seat.y,
    offsetX: SEAT_RADIUS,
    offsetY: 7,
    width: SEAT_RADIUS * 2,
    rotation: -(props.element.rotation || 0),
    text: seat.label ?? '',
    fontSize: 13,
    align: 'center',
    fill: state && state !== 'free' ? '#FFFFFF' : '#334155',
    listening: false,
  };
};
</script>

<template>
  <konva-group :config="group">
    <template v-for="seat in element.seats ?? []" :key="seat.id">
      <konva-circle
        :config="seatConfig(seat)"
        @click="(e: KonvaEventObject<MouseEvent>) => emit('seat-click', seat.id, element.id, e)"
        @tap="(e: KonvaEventObject<MouseEvent>) => emit('seat-click', seat.id, element.id, e)"
      />
      <konva-text v-if="showLabels && seat.label" :config="labelConfig(seat)" />
    </template>
  </konva-group>
</template>
