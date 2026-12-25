<script setup lang="ts">
import { states } from "@pma/legal";

defineProps<{ q?: string; state?: string; kind?: string; compact?: boolean }>();
</script>

<template>
  <form
    class="finder places"
    action="/find"
    method="get"
    role="search"
    aria-label="Places"
  >
    <div class="finder__field places__name">
      <label for="place-q">Place or district name</label>
      <input
        id="place-q"
        name="q"
        type="search"
        :value="q"
        maxlength="200"
        placeholder="Try Kansas City"
      />
    </div>
    <div class="finder__field">
      <label for="place-state">State</label>
      <select id="place-state" name="state">
        <option value="">All states and DC</option>
        <option
          v-for="s in states"
          :key="s.code"
          :value="s.code"
          :selected="s.code === state"
        >
          {{ s.name }}
        </option>
      </select>
    </div>
    <div v-if="!compact" class="finder__field">
      <label for="place-kind">Type</label>
      <select id="place-kind" name="kind">
        <option value="">Any type</option>
        <option
          v-for="(label, code) in jurisdictionKindLabels"
          :key="code"
          :value="code"
          :selected="code === kind"
        >
          {{ label }}
        </option>
      </select>
    </div>
    <button type="submit" class="button">
      Find a place
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M3 10H17M11 4l6 6-6 6" />
      </svg>
    </button>
  </form>
</template>

<style scoped>
.places {
  --finder-field-basis: 12rem;
  gap: var(--space-2);
}

.finder__field {
  min-width: 0;
  font-weight: var(--weight-strong);
  color: var(--color-ink);
  gap: 0.45rem;
}

.places__name {
  flex: 2 1 19rem;
}

.places :is(input, select, button) {
  min-height: 3rem;
  font-size: 1rem;
  padding-inline: 0.875rem;
}

.places input::placeholder {
  color: var(--color-ink-muted);
  opacity: 1;
}

@media (max-width: 44rem) {
  .places {
    --finder-field-basis: 8rem;
    gap: 0.75rem;
  }
  .places__name,
  .places button {
    flex-basis: 100%;
  }
}
</style>
