<script setup lang="ts">
/**
 * Meetings near the visitor, filled in by the browser: the page around it is
 * cached for everyone, so the server never renders a place here. The place is
 * an estimate from their connection until they pick one.
 */
import { states } from "@pma/legal";

import { findPath } from "../../shared/utils/find-query.ts";

const { data, error, refresh } = useNearby();
const locale = useLocale();
const saved = useCookie<string | null>(placeCookie, {
  maxAge: placeMaxAge,
  sameSite: "lax",
  path: "/",
});

const near = computed(() => (data.value?.place ? data.value : null));
/** The state searched, which for a ZIP code is its county's. */
const stateName = computed(() => stateNames.get(near.value?.state ?? "") ?? "");
const title = computed(() => {
  if (!near.value) return "Meetings near you";
  const { city, zip, state: placeState } = near.value.place;
  const name = city ?? zip;
  return name && near.value.scope === "local"
    ? `Near ${name}, ${stateNames.get(placeState)}`
    : `Meetings in ${stateName.value}`;
});
/** Past this far away, a month and day alone could mean another year's. */
const yearNeededMs = 300 * 24 * 60 * 60 * 1000;
const lists = computed(() => {
  const now = Date.now();
  return [
    { label: "Coming up", meetings: near.value?.upcoming ?? [] },
    { label: "Recent", meetings: near.value?.recent ?? [] },
  ]
    .filter((list) => list.meetings.length > 0)
    .map(({ label, meetings }) => ({
      label,
      meetings: meetings.map((m) => {
        const { month, day, time, year } = meetingDateParts(
          m.startAt,
          m.timeZone,
          locale,
        );
        return Object.assign({}, m, {
          month,
          day,
          time:
            Math.abs(Date.parse(m.startAt) - now) < yearNeededMs
              ? time
              : `${time} (${year})`,
          date: formatMeetingDate(m.startAt, m.timeZone, locale),
        });
      }),
    }));
});
/** The next meeting going ahead, the one marked in yellow. */
const nextId = computed(() => near.value?.upcoming[0]?.id);

/**
 * The visitor's city or ZIP code when we can't tell which county it's in, as
 * with many unincorporated communities. We may well track places around it.
 */
const unplaced = computed(() => {
  if (!near.value?.total || near.value.cityFound) return null;
  const { city, zip } = near.value.place;
  return city ?? (zip && `ZIP code ${zip}`);
});

const note = computed(() => {
  if (!data.value && !error.value) return "Looking for meetings near you…";
  if (!near.value) return "Pick a state to see its public meetings here.";
  if (unplaced.value) {
    return `We couldn’t tell which county ${unplaced.value} is in, so this is all of ${stateName.value}. Try a nearby city.`;
  }
  const county = countyNote(near.value);
  if (near.value.picked) return county ?? "Showing the place you picked.";
  const guess = "A guess from your internet connection, so it may be wrong.";
  return county ? `${guess} ${county}` : guess;
});
/** What we don't cover yet: the visitor's city or county, or their whole state. */
const missing = computed(() => {
  if (near.value?.scope !== "state") return null;
  const { place, county, cityFound, total } = near.value;
  if (cityFound && place.city) return { name: place.city, where: "around" };
  if (county) return { name: county.name, where: "in" };
  return total ? null : { name: stateName.value, where: "in" };
});

/** What the finder can look the place up by. */
const findName = computed(() => (near.value ? finderName(near.value) : null));
/** The ZIP code's other counties, each with the pick that shows it. */
const otherCounties = computed(() => {
  const { zip } = near.value?.place ?? {};
  if (!zip) return [];
  return (near.value?.county?.others ?? []).map((c) => ({
    name:
      c.state === near.value?.state
        ? c.name
        : `${c.name}, ${stateNames.get(c.state)}`,
    pick: formatPlace({ state: c.state, city: null, zip, county: c.fips }),
  }));
});

const editing = ref(false);
const saving = ref(false);
/** A city, town or ZIP code. */
const where = ref("");
const state = ref("");
const change = useTemplateRef("change");
const stateField = useTemplateRef("stateField");

/** Opens the form on the current place, and moves focus into it. */
async function edit(): Promise<void> {
  const place = near.value?.place;
  where.value = (near.value?.picked && place?.zip) || (place?.city ?? "");
  state.value = place?.state ?? "";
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
  const place = toPlace(state.value, where.value);
  if (place) await use(formatPlace(place));
}
</script>

<template>
  <section class="near" aria-labelledby="near-title">
    <header class="near__head">
      <div>
        <h2 id="near-title">{{ title }}</h2>
        <p class="near__note" role="status">{{ note }}</p>
        <p v-if="otherCounties.length > 0" class="near__note near__others">
          Also in:
          <template v-for="(c, i) in otherCounties" :key="c.pick"
            ><template v-if="i > 0">, </template
            ><button
              type="button"
              class="near__link"
              :disabled="saving"
              @click="use(c.pick)"
            >
              {{ c.name }}
            </button></template
          >
        </p>
      </div>
      <button
        v-if="near && !editing"
        ref="change"
        type="button"
        class="button button--secondary"
        @click="edit"
      >
        Change place
      </button>
    </header>

    <form
      v-if="editing || (!near && (data || error))"
      class="near__form"
      aria-label="Your place"
      @submit.prevent="submit"
    >
      <div class="finder">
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
          <label for="near-city">Your city, town or ZIP code (optional)</label>
          <input
            id="near-city"
            v-model="where"
            type="text"
            :maxlength="cityMaxLength"
            autocomplete="address-level2"
          />
        </div>
      </div>
      <div class="near__actions">
        <button type="submit" class="button" :disabled="saving">
          Show meetings
        </button>
        <button
          v-if="near"
          type="button"
          class="button button--secondary"
          @click="editing = false"
        >
          Cancel
        </button>
        <button
          v-if="near?.picked"
          type="button"
          class="near__link near__guess"
          :disabled="saving"
          @click="use(null)"
        >
          Guess my location
        </button>
      </div>
    </form>

    <!-- The shape of the answer while it loads. -->
    <div v-if="!data && !error" class="near__waiting" aria-hidden="true">
      <span v-for="n in 3" :key="n" />
    </div>

    <template v-if="near">
      <div v-if="missing && !editing" class="near__missing">
        <p>
          We don’t track meetings {{ missing.where }} {{ missing.name }} yet.
          You can request coverage of any council, board or commission there.
        </p>
        <NuxtLink
          class="button"
          :to="
            findPath({
              query: findName ?? '',
              state: near.place.state,
            })
          "
          >Find {{ findName ?? "your local government" }}</NuxtLink
        >
      </div>

      <p v-if="missing && near.total" class="near__elsewhere">
        Elsewhere in {{ stateName }}
      </p>
      <div v-for="list in lists" :key="list.label" class="near__list">
        <h3>{{ list.label }}</h3>
        <ul>
          <li v-for="m in list.meetings" :key="m.id" class="meeting">
            <span
              class="meeting__date"
              :class="{ 'meeting__date--next': m.id === nextId }"
              aria-hidden="true"
            >
              <span>{{ m.month }}</span>
              <strong>{{ m.day }}</strong>
            </span>
            <div>
              <NuxtLink :to="m.path" class="meeting__link"
                >{{ m.body
                }}<span class="visually-hidden"
                  ><template v-if="m.displayTitle !== m.body"
                    >, {{ m.displayTitle }}</template
                  >, {{ m.place }}, {{ m.date }}</span
                ></NuxtLink
              >
              <MeetingStatusTag
                v-if="m.status === 'rescheduled'"
                :status="m.status"
              />
              <p>
                <template v-if="m.displayTitle !== m.body"
                  >{{ m.displayTitle }}, </template
                >{{ m.place }}
              </p>
              <p>
                <time :datetime="m.startAt">{{ m.time }}</time>
              </p>
            </div>
          </li>
        </ul>
      </div>

      <div v-if="near.total" class="near__places">
        <h3>Places we track</h3>
        <ul>
          <li v-for="p in near.places" :key="p.id">
            <NuxtLink :to="p.path">{{ p.name }}</NuxtLink>
          </li>
          <li v-if="near.total > near.places.length || near.scope === 'local'">
            <NuxtLink :to="findPath({ show: 'places', state: near.state })"
              >All in {{ stateName }}</NuxtLink
            >
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>

<style scoped>
.near {
  min-width: 0;
}

.near__head {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  justify-content: space-between;
  margin-bottom: var(--space-3);
}

.near__head .button {
  flex: none;
}

.near h2 {
  margin: 0 0 0.25rem;
  font-size: var(--text-2xl);
}

.near h3 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}

.near p {
  margin: 0;
}

.near ul {
  margin: 0;
  padding: 0;
  max-width: none;
  list-style: none;
}

.near li {
  margin: 0;
}

.near .near__note {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.near__form,
.near__missing {
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--color-paper-muted);
}

.near__form .finder {
  margin-bottom: var(--space-2);
}

.near__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  align-items: center;
}

.near__link {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--color-ink);
  font: inherit;
  text-decoration: underline;
  text-decoration-color: var(--color-link-underline);
  text-underline-offset: 0.2em;
  cursor: pointer;
}

.near__guess {
  min-height: 2.25rem;
  font-size: var(--text-sm);
}

/* Room to tap each one when they wrap. */
.near__others {
  line-height: 1.75;
}

.near__missing p {
  margin-bottom: var(--space-2);
}

.near .near__elsewhere {
  margin-bottom: var(--space-2);
  font-size: var(--text-xl);
  font-weight: var(--weight-heading);
}

.near__list {
  margin-bottom: var(--space-4);
}

.near__waiting {
  display: grid;
  gap: var(--space-2);
}

.near__waiting span {
  height: 3.75rem;
  border-radius: var(--radius);
  background: var(--color-paper-muted);
}

.meeting {
  display: grid;
  grid-template-columns: 3.75rem minmax(0, 1fr);
  gap: var(--space-2);
  align-items: center;
  padding-block: 0.625rem;
  overflow-wrap: anywhere;
}

/* A page from a desk calendar; the next meeting's is highlighted. */
.meeting__date {
  display: grid;
  align-content: center;
  align-self: start;
  min-height: 3.75rem;
  border-radius: var(--radius);
  background: var(--color-paper-muted);
  font-size: var(--text-xs);
  font-weight: var(--weight-label);
  line-height: 1.2;
  text-align: center;
}

.meeting__date strong {
  font-size: 1.5rem;
  font-variant-numeric: tabular-nums;
  font-weight: var(--weight-heading);
  letter-spacing: -0.02em;
  line-height: 1.1;
}

.meeting__date--next {
  background: var(--color-highlight);
  color: var(--color-on-highlight);
}

.meeting__link {
  font-size: var(--text-lg);
  font-weight: var(--weight-strong);
  line-height: 1.35;
}

.meeting__link + .tag {
  margin-left: var(--space-1);
}

.meeting p {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.near__places ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem var(--space-3);
  font-size: var(--text-sm);
}

@media (max-width: 46rem) {
  /* Keeps the links below out of view until the answer is in. */
  .near {
    min-height: 20rem;
  }
}

/* It takes a script to fill this in. */
@media (scripting: none) {
  .near {
    display: none;
  }
}
</style>
