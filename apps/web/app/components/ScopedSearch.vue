<script setup lang="ts">
const locale = useLocale();
/** A filter shown in the search bar, sent as a query parameter while ticked. */
interface ScopeToken {
  name: string;
  value: string;
  kind: string;
  label: string;
  /** The body's place, kept whole when a long label is cut. */
  place?: string;
}

const route = useRoute();
const onSearchPage = computed(() => route.path === "/search");

/**
 * Reads one query parameter as a string.
 * @param name The parameter.
 * @returns Its first value, or an empty string.
 */
function param(name: string): string {
  const value = route.query[name];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === "string" ? first : "";
}

/** Path sections that name a record the search can be scoped to. */
const placeKinds: Record<string, "jurisdiction" | "body" | "meeting"> = {
  jurisdictions: "jurisdiction",
  bodies: "body",
  meetings: "meeting",
};

/**
 * The record to scope the search to: the one in the URL, or on the search
 * page the narrowest one in the query.
 */
const place = computed(() => {
  if (onSearchPage.value) {
    for (const kind of ["meeting", "body", "jurisdiction"] as const) {
      const id = param(kind);
      if (id) return { kind, id };
    }
    return null;
  }
  const [, section = "", id] = route.path.split("/");
  const kind = placeKinds[section];
  return kind && id ? { kind, id } : null;
});

// Only this place and a few of its bodies: never the whole site.
const { data: nav } = await useFetch("/api/nav", {
  query: computed(() => place.value ?? {}),
});

/**
 * Tokens for the place (body or jurisdiction) and meeting being viewed.
 * @returns The place tokens, if any.
 */
function placeTokens(): ScopeToken[] {
  const n = place.value && nav.value;
  if (!n) return [];
  const body = n.bodies.find((b) => b.id === n.bodyId);
  const found: ScopeToken[] = [
    body
      ? {
          name: "body",
          value: body.id,
          kind: "in",
          label: body.name,
          place: n.jurisdiction.name,
        }
      : {
          name: "jurisdiction",
          value: n.jurisdiction.id,
          kind: "in",
          label: n.jurisdiction.name,
        },
  ];
  if (n.meeting) {
    found.push({
      name: "meeting",
      value: n.meeting.id,
      kind: "meeting on",
      label: formatDate(n.meeting.date, locale),
    });
  }
  return found;
}

/**
 * Tokens for the search page's own filters: record type, transcript and date
 * range.
 * @returns The filter tokens, if any.
 */
function filterTokens(): ScopeToken[] {
  if (!onSearchPage.value) return [];
  const found: ScopeToken[] = [];
  const type = param("type");
  if (type && artifactTypeLabels[type]) {
    found.push({
      name: "type",
      value: type,
      kind: "only",
      label: (
        artifactTypePlurals[type] ?? artifactTypeLabels[type]
      ).toLowerCase(),
    });
  }
  const transcript = param("transcript");
  if (transcript === "yes" || transcript === "no") {
    found.push({
      name: "transcript",
      value: transcript,
      kind: "only",
      label:
        transcript === "yes"
          ? "meetings with transcripts"
          : "meetings without transcripts",
    });
  }
  for (const [name, kind] of [
    ["from", "from"],
    ["to", "to"],
  ] as const) {
    const date = param(name);
    if (date)
      found.push({ name, value: date, kind, label: formatDate(date, locale) });
  }
  return found;
}

const tokens = computed<ScopeToken[]>(() => [
  ...placeTokens(),
  ...filterTokens(),
]);

/** Filters whose names can be long; the others, such as dates, stay whole. */
const placeNames = new Set(["body", "jurisdiction"]);

const query = computed(() => (onSearchPage.value ? param("q") : ""));
const sort = computed(() => (onSearchPage.value ? param("sort") : ""));
const placeholder = computed(() =>
  tokens.value.some((t) => t.name === "meeting")
    ? "Search this meeting"
    : tokens.value.length > 0
      ? "Search here"
      : "Search agendas and minutes",
);
</script>

<template>
  <!-- A plain GET form: ticked filters are sent, unticked ones are not. -->
  <form
    class="scoped-search"
    action="/search"
    method="get"
    role="search"
    aria-label="Meeting records"
  >
    <div class="scoped-search__bar">
      <svg
        class="scoped-search__icon"
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="M20 20l-3.5-3.5" />
      </svg>
      <fieldset v-if="tokens.length" class="scoped-search__scope">
        <legend class="visually-hidden">Search only within</legend>
        <label
          v-for="token in tokens"
          :key="token.name"
          class="scoped-search__token"
          :class="{
            'scoped-search__token--whole': !placeNames.has(token.name),
          }"
        >
          <input
            type="checkbox"
            :name="token.name"
            :value="token.value"
            checked
          />
          <span class="scoped-search__kind">{{ token.kind }}</span>
          <span class="scoped-search__label"
            ><span class="scoped-search__name">{{
              token.place ? `${token.label},` : token.label
            }}</span
            ><span v-if="token.place" class="scoped-search__place">{{
              ` ${token.place}`
            }}</span></span
          >
        </label>
      </fieldset>
      <label for="site-search" class="visually-hidden">Search for</label>
      <input
        id="site-search"
        class="scoped-search__input"
        name="q"
        type="search"
        :value="query"
        :placeholder="placeholder"
        maxlength="200"
      />
      <input v-if="sort" type="hidden" name="sort" :value="sort" />
      <button type="submit" class="button scoped-search__go">Search</button>
    </div>
    <p v-if="tokens.length" class="scoped-search__hint">
      Untick a filter to search wider.
    </p>
  </form>
</template>

<style scoped>
/*
 * The search bar carries the page's place as filters, so searching from a
 * meeting searches that meeting, and unticking widens the search.
 */
.scoped-search {
  width: 100%;
}

.scoped-search__bar {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  min-height: 2.5rem;
  padding: 0.25rem 0.25rem 0.25rem 0.75rem;
  border: var(--border-control);
  border-radius: var(--radius-lg);
  background: var(--color-paper-muted);
}

.scoped-search__bar:focus-within {
  border-color: var(--color-ink-muted);
  background: var(--color-paper);
}

.scoped-search__icon {
  flex: none;
  width: 1rem;
  height: 1rem;
  color: var(--color-ink-muted);
  fill: none;
  stroke: currentcolor;
  stroke-linecap: round;
  stroke-width: 2;
}

/*
 * The place and meeting share the field's line, and the place is cut to fit.
 * Filters that would be cut too short to read wrap, beside the field.
 */
.scoped-search__scope {
  display: flex;
  flex: 0 1 auto;
  flex-wrap: wrap;
  gap: 0.375rem;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

/* A ticked filter is a pale yellow chip; unticked, a dashed outline. */
.scoped-search__token {
  display: inline-flex;
  flex: 1 1 10rem;
  gap: 0.375rem;
  align-items: center;
  min-width: 0;
  max-width: max-content;
  min-height: 1.75rem;
  padding: 0 0.5rem 0 0.375rem;
  border: 1px solid transparent;
  border-radius: var(--radius);
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
  font-size: var(--text-sm);
  line-height: 1.2;
  cursor: pointer;
}

.scoped-search__token--whole {
  flex: none;
}

.scoped-search__token input {
  flex: none;
  width: 0.875rem;
  height: 0.875rem;
  margin: 0;
  accent-color: var(--color-ink);
}

.scoped-search__token:has(input:not(:checked)) {
  border-color: var(--color-control);
  border-style: dashed;
  background: transparent;
  color: var(--color-ink-muted);
}

.scoped-search__token:has(input:focus-visible) {
  outline: 2px solid var(--color-focus-text);
  box-shadow: 0 0 0 5px var(--color-focus);
}

.scoped-search__kind {
  flex: none;
}

.scoped-search__label {
  display: flex;
  min-width: 0;
  max-width: 18rem;
  font-weight: var(--weight-strong);
  white-space: nowrap;
}

/* A long body name is cut first, so its place stays readable. */
.scoped-search__name,
.scoped-search__place {
  overflow: hidden;
  text-overflow: ellipsis;
}

.scoped-search__name {
  flex: 0 100 auto;
  min-width: 3rem;
}

.scoped-search__place {
  flex: 0 1 auto;
  white-space: pre;
}

.scoped-search__input {
  flex: 1 1 7rem;
  min-width: 7rem;
  min-height: 2rem;
  padding: 0 0.25rem;
  border: 0;
  border-radius: 0;
  background: transparent;
}

/* The whole bar shows the field's focus ring. */
.scoped-search__input:focus-visible {
  outline: 0;
  box-shadow: none;
}

.scoped-search__bar:has(.scoped-search__input:focus-visible) {
  outline: 2px solid var(--color-focus-text);
  box-shadow: 0 0 0 5px var(--color-focus);
}

.scoped-search__input::placeholder {
  color: var(--color-ink-muted);
  opacity: 1;
}

.scoped-search__go {
  flex: none;
  min-height: 2rem;
  padding-inline: 0.75rem;
}

.scoped-search__hint {
  max-width: none;
  margin: 0.25rem 0 0;
  color: var(--color-ink-muted);
  font-size: var(--text-xs);
}

/*
 * Phones: filters on their own line above the box, wrapping if there are
 * several. A long name is cut with an ellipsis rather than wrapping.
 */
@media (max-width: 40rem) {
  .scoped-search__bar {
    flex-wrap: wrap;
    padding: 0.25rem 0.25rem 0.25rem 0.5rem;
  }

  .scoped-search__icon {
    display: none;
  }

  .scoped-search__scope {
    flex: 1 1 100%;
  }

  .scoped-search__token {
    flex: 0 1 auto;
    font-size: var(--text-xs);
  }

  .scoped-search__input {
    flex-basis: 8rem;
  }
}
</style>
