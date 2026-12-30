<script setup lang="ts">
import { encode } from "uqr";

/**
 * A QR code drawn as SVG squares, such as an authenticator app's setup link.
 * Dark squares on the yellow highlight, which keeps its colors in dark mode,
 * since scanners need dark on light.
 */
const props = defineProps<{ value: string; label: string }>();

const qr = computed(() => encode(props.value, { border: 2 }));
const cells = computed(() =>
  qr.value.data.flatMap((row, y) =>
    row.flatMap((on, x) => (on ? [{ x, y }] : [])),
  ),
);
</script>

<template>
  <svg
    class="qr-code"
    :viewBox="`0 0 ${qr.size} ${qr.size}`"
    role="img"
    :aria-label="props.label"
    shape-rendering="crispEdges"
  >
    <rect :width="qr.size" :height="qr.size" fill="var(--color-highlight)" />
    <rect
      v-for="cell in cells"
      :key="`${cell.x}-${cell.y}`"
      :x="cell.x"
      :y="cell.y"
      width="1"
      height="1"
      fill="var(--color-on-highlight)"
    />
  </svg>
</template>

<style scoped>
.qr-code {
  width: 12rem;
  height: 12rem;
  margin-bottom: var(--space-2);
}
</style>
