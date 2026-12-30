<script setup lang="ts">
import { states } from "@pma/legal";
import type { Directive } from "vue";

import type { FindQuery } from "../../shared/utils/find-query.ts";

/**
 * `filters` fills in the form; `compact` leaves out the less used fields;
 * `near` starts it from the visitor's own place, once that's known.
 */
const props = defineProps<{
  filters?: FindQuery;
  compact?: boolean;
  near?: { state: string; name: string | null } | null;
}>();

const placeholder = computed(() => {
  if (!props.near) return "Try Clackamas County";
  return props.near.name ? `Try ${props.near.name}` : "Try a city or county";
});

// Vue writes a bound value again on every render, such as when the placeholder
// changes, so this follows what's typed.
const name = ref(props.filters?.query ?? "");
watch(
  () => props.filters?.query,
  (query) => {
    name.value = query ?? "";
  },
);

// Taking over the server's page (hydration) sets every field back to what the
// server rendered. These hooks run just before and just after that, so what
// the visitor entered while the scripts loaded is put back.
const entered = new Map<HTMLInputElement | HTMLSelectElement, string>();
const vKeepEntered: Directive<HTMLFormElement> = {
  created(form) {
    for (const field of form.querySelectorAll<
      HTMLInputElement | HTMLSelectElement
    >("select, input[type=search]")) {
      entered.set(field, field.value);
    }
  },
  beforeMount() {
    for (const [field, value] of entered) {
      field.value = value;
      field.dispatchEvent(new Event("input"));
    }
    entered.clear();
  },
};

// Set on the element, not bound, so a state the visitor chose is kept, even
// one chosen before the page's scripts loaded.
const stateField = useTemplateRef("stateField");
let suggested = "";
watch(
  () => props.near?.state,
  (state = "") => {
    const field = stateField.value;
    if (!field || field.value !== suggested) return;
    field.value = state;
    suggested = state;
  },
  { flush: "post" },
);
onMounted(() => {
  const field = stateField.value;
  if (!field || !props.near || field.value) return;
  suggested = props.near.state;
  field.value = suggested;
});
</script>

<template>
  <form
    v-keep-entered
    class="finder places"
    action="/find"
    method="get"
    role="search"
    aria-label="Places and public bodies"
  >
    <input
      v-if="filters && filters.show !== 'all'"
      type="hidden"
      name="show"
      :value="filters.show"
    />
    <div class="finder__field places__name">
      <label for="place-q">Place or public body</label>
      <input
        id="place-q"
        name="q"
        type="search"
        :value="name"
        @input="name = ($event.target as HTMLInputElement).value"
        maxlength="200"
        :placeholder="placeholder"
      />
    </div>
    <div class="finder__field">
      <label for="place-state">State</label>
      <select id="place-state" ref="stateField" name="state">
        <option value="">All states and DC</option>
        <option
          v-for="s in states"
          :key="s.code"
          :value="s.code"
          :selected="s.code === filters?.state"
        >
          {{ s.name }}
        </option>
      </select>
    </div>
    <div v-if="!compact" class="finder__field">
      <label for="place-kind">Type of place</label>
      <select id="place-kind" name="kind">
        <option value="">Any type</option>
        <option
          v-for="(label, code) in jurisdictionKindLabels"
          :key="code"
          :value="code"
          :selected="code === filters?.kind"
        >
          {{ label }}
        </option>
      </select>
    </div>
    <label v-if="filters?.show === 'bodies'" class="places__check">
      <input
        name="dissolved"
        type="checkbox"
        value="1"
        :checked="filters.includeDissolved"
      />
      Include dissolved bodies
    </label>
    <button type="submit" class="button">
      Find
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
  --select-inset: 0.875rem;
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

.places__check {
  display: inline-flex;
  gap: var(--space-1);
  align-items: center;
  min-height: 3rem;
  font-size: var(--text-sm);
  cursor: pointer;
}

.places :is(input:not([type="checkbox"]), select, button) {
  min-height: 3rem;
  font-size: var(--text-base);
}

.places :is(input:not([type="checkbox"]), button) {
  padding-inline: 0.875rem;
}

.places input::placeholder {
  color: var(--color-ink-muted);
  opacity: 1;
}

@media (max-width: 44rem) {
  .places {
    /* Two side by side only where "All states and DC" fits in one. */
    --finder-field-basis: 11.75rem;
    gap: 0.75rem;
  }
  .places__name,
  .places button {
    flex-basis: 100%;
  }
}
</style>
