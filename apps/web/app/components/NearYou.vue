<script setup lang="ts">
/**
 * Meetings near the visitor, filled in by the browser: the page around it is
 * cached for everyone, so the server never renders a place here. The place is
 * an estimate from their connection until they pick one.
 */
import { states } from "@pma/legal";

import { findPath } from "../../shared/utils/find-query.ts";

const { data, error, refresh } = useFetch("/api/nearby", {
  key: "nearby",
  server: false,
  lazy: true,
});
const locale = useLocale();
const saved = useCookie<string | null>(placeCookie, {
  maxAge: placeMaxAge,
  sameSite: "lax",
  path: "/",
});

const near = computed(() => (data.value?.place ? data.value : null));
const stateName = computed(
  () => stateNames.get(near.value?.place.state ?? "") ?? "",
);
const title = computed(() => {
  if (!near.value) return "Meetings near you";
  const { city } = near.value.place;
  return city && near.value.scope === "local"
    ? `Near ${city}, ${stateName.value}`
    : `Meetings in ${stateName.value}`;
});
const lists = computed(() =>
  [
    { label: "Coming up", meetings: near.value?.upcoming ?? [] },
    { label: "Recent", meetings: near.value?.recent ?? [] },
  ].filter((list) => list.meetings.length > 0),
);

const editing = ref(false);
const saving = ref(false);
const city = ref("");
const state = ref("");
const change = useTemplateRef("change");
const stateField = useTemplateRef("stateField");

/** Opens the form on the current place, and moves focus into it. */
async function edit(): Promise<void> {
  city.value = near.value?.place.city ?? "";
  state.value = near.value?.place.state ?? "";
  editing.value = true;
  await nextTick();
  stateField.value?.focus();
}

/**
 * Keeps a pick, or forgets it, and shows that place's meetings.
 * @param place The cookie's new value; null goes back to the estimate.
 */
async function use(place: string | null): Promise<void> {
  saving.value = true;
  saved.value = place;
  // The cookie is written before the next tick, and the request reads it.
  await nextTick();
  await refresh();
  saving.value = false;
  editing.value = false;
  await nextTick();
  (change.value ?? stateField.value)?.focus();
}

/** Uses the place in the form. */
async function submit(): Promise<void> {
  const place = toPlace(state.value, city.value);
  if (place) await use(formatPlace(place));
}
</script>

<template>
  <section class="near" aria-labelledby="near-title">
    <h2 id="near-title">{{ title }}</h2>
    <p v-if="!data && !error" class="near__note">
      Looking for meetings near you…
    </p>
    <template v-else>
      <p v-if="near" class="near__note">
        <span role="status">{{
          near.picked
            ? "Showing the place you picked."
            : "We guessed this from your internet connection, so it may be wrong."
        }}</span>
        <button
          v-if="!editing"
          ref="change"
          type="button"
          class="near__change"
          @click="edit"
        >
          Change place
        </button>
      </p>
      <p v-else class="near__note">
        Pick a state to see its public meetings here.
      </p>

      <form
        v-if="editing || !near"
        class="finder"
        aria-label="Your place"
        @submit.prevent="submit"
      >
        <div class="finder__field">
          <label for="near-state">Your state</label>
          <select id="near-state" ref="stateField" v-model="state" required>
            <option value="" disabled>Choose one</option>
            <option v-for="s in states" :key="s.code" :value="s.code">
              {{ s.name }}
            </option>
          </select>
        </div>
        <div class="finder__field">
          <label for="near-city">Your city or town (optional)</label>
          <input
            id="near-city"
            v-model="city"
            type="text"
            :maxlength="cityMaxLength"
            autocomplete="address-level2"
          />
        </div>
        <button type="submit" class="button" :disabled="saving">
          Show meetings
        </button>
        <button
          v-if="near?.picked"
          type="button"
          class="button button--secondary"
          :disabled="saving"
          @click="use(null)"
        >
          Guess my location
        </button>
        <button
          v-if="near"
          type="button"
          class="button button--secondary"
          @click="editing = false"
        >
          Cancel
        </button>
      </form>

      <template v-if="near">
        <p v-if="near.scope === 'state' && near.place.city">
          We don’t track meetings around {{ near.place.city }} yet.
          <NuxtLink
            :to="findPath({ query: near.place.city, state: near.place.state })"
            >Find {{ near.place.city }} to request coverage</NuxtLink
          >.
          <template v-if="near.total">
            These are from elsewhere in {{ stateName }}.
          </template>
        </p>
        <p v-else-if="!near.total">
          We don’t track meetings in {{ stateName }} yet.
          <NuxtLink :to="findPath({ state: near.place.state })"
            >Find your local government to request coverage</NuxtLink
          >.
        </p>
        <div v-if="lists.length" class="near__lists">
          <div v-for="list in lists" :key="list.label">
            <h3>{{ list.label }}</h3>
            <ul class="near__meetings">
              <li v-for="m in list.meetings" :key="m.id">
                <NuxtLink :to="m.path">{{ m.title }}</NuxtLink>
                <MeetingStatusTag
                  v-if="m.status === 'cancelled' || m.status === 'rescheduled'"
                  :status="m.status"
                />
                <span class="near__detail">{{ m.body }}, {{ m.place }}</span>
                <time :datetime="m.startAt" class="near__detail">{{
                  formatMeetingTime(m.startAt, m.timeZone, locale)
                }}</time>
              </li>
            </ul>
          </div>
        </div>
        <p v-if="near.total" class="near__places">
          <span>Places we track:</span>
          <NuxtLink v-for="p in near.places" :key="p.id" :to="p.path">{{
            p.name
          }}</NuxtLink>
          <NuxtLink
            v-if="near.total > near.places.length || near.scope === 'local'"
            :to="findPath({ show: 'places', state: near.place.state })"
            >All in {{ stateName }}</NuxtLink
          >
        </p>
      </template>
    </template>
  </section>
</template>

<style scoped>
/* Last on the page, so that filling it in moves only the footer. */
.near {
  margin-top: var(--space-6);
  padding-top: var(--space-3);
  border-top: var(--border-strong);
}

/* It takes a script to fill this in. */
@media (scripting: none) {
  .near {
    display: none;
  }
}

.near h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-xl);
}

.near h3 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}

.near__note,
.near__detail,
.near__places {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.near__change {
  min-height: 1.5rem;
  padding: 0 var(--space-1);
  border: 0;
  background: transparent;
  color: var(--color-ink);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.near__lists {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
  gap: var(--space-3) var(--space-5);
}

.near__meetings {
  margin: 0;
  padding: 0;
  max-width: none;
  list-style: none;
}

.near__meetings li {
  margin: 0;
  padding-block: var(--space-1);
  border-top: 1px solid var(--color-border);
  overflow-wrap: anywhere;
}

.near__detail {
  display: block;
}

.near__places {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  margin-top: var(--space-3);
  max-width: none;
}
</style>
