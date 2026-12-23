<script setup lang="ts">
import { ocdDivisionId, stateTimeZones, states, usTimeZones } from "@pma/legal";
import type { BodyListing } from "@pma/plugins";

definePageMeta({ key: (route) => route.fullPath });
useHead({
  title: "Add a place",
  meta: [{ name: "robots", content: "noindex" }],
});

const { data: plugins } = await useFetch("/api/admin/plugins", {
  default: () => [],
});

const kinds = [
  "city",
  "county",
  "school_district",
  "special_district",
  "township",
  "regional",
  "tribal",
  "state",
] as const;

const id = useId();
const census = String(useRoute().query.census ?? "");
const { data: entry } = await useFetch("/api/tracking", {
  query: { census },
  immediate: Boolean(census),
});
const { data: requests } = await useFetch("/api/admin/jurisdictions/requests", {
  query: { census },
  immediate: Boolean(census),
});
const enable = ref(false);

const place = reactive({
  state: entry.value?.state ?? "",
  classification: entry.value?.kind ?? "city",
  name: entry.value?.name ?? "",
  divisionId: entry.value?.divisionId ?? "",
  timeZone: stateTimeZones[entry.value?.state ?? ""] ?? "",
  url: entry.value?.website ?? "",
});
const platformUrl = ref("");
const source = reactive({ pluginId: "", config: "{}" });
const detected = ref<
  { pluginId: string; config: Record<string, unknown> }[] | null
>(null);
const bodies = ref<
  (BodyListing & { pick: boolean; kind: BodyKind; governing: boolean })[]
>([]);
watch(
  [source, bodies, place],
  () => {
    enable.value = false;
  },
  { deep: true },
);
const issues = ref<string[]>([]);
const pending = ref("");

const proposedDivision = computed(() =>
  place.state && place.name
    ? ocdDivisionId(place.state, place.classification as never, place.name)
    : "",
);
const act = computed(() => states.find((s) => s.code === place.state)?.act);

watch(
  () => place.state,
  (code) => {
    place.timeZone = stateTimeZones[code] ?? place.timeZone;
  },
);

/**
 * Settings for a plugin, with the place's time zone where the plugin
 * takes one.
 * @param pluginId The plugin.
 * @param config What it proposed.
 * @returns The settings as JSON text.
 */
function withTimeZone(
  pluginId: string,
  config: Record<string, unknown>,
): string {
  const schema = plugins.value.find((p) => p.id === pluginId)
    ?.configJsonSchema as
    | { properties?: Record<string, unknown> }
    | null
    | undefined;
  const zone =
    schema?.properties && "timeZone" in schema.properties && place.timeZone;
  return JSON.stringify(zone ? { ...config, timeZone: zone } : config, null, 2);
}

/**
 * Runs one step, showing its problems.
 * @param step The step's name, for the button.
 * @param work The step.
 */
async function attempt(step: string, work: () => Promise<void>): Promise<void> {
  pending.value = step;
  issues.value = [];
  try {
    await work();
  } catch (caught) {
    const failure = caught as {
      data?: { statusMessage?: string; data?: { issues?: string[] } };
    };
    issues.value = failure.data?.data?.issues ?? [
      failure.data?.statusMessage ?? "That didn't work.",
    ];
  } finally {
    pending.value = "";
  }
}

/** Asks every plugin whether it reads the platform's address. */
async function detect(): Promise<void> {
  await attempt("detect", async () => {
    const found = await $fetch("/api/admin/jurisdictions/detect", {
      method: "POST",
      body: { url: platformUrl.value },
    });
    detected.value = found;
    const first = found[0];
    if (first) {
      source.pluginId = first.pluginId;
      source.config = withTimeZone(first.pluginId, first.config);
    }
  });
}

/** Lists the platform's bodies for the chosen plugin and settings. */
async function listBodies(): Promise<void> {
  await attempt("bodies", async () => {
    const result = await $fetch("/api/admin/jurisdictions/bodies", {
      method: "POST",
      body: source,
    });
    if (!result.ok) {
      issues.value = [result.error, ...(result.issues ?? [])];
      return;
    }
    bodies.value = result.bodies.map((b, index) => ({
      identifier: b.identifier,
      name: b.name,
      pick: false,
      kind: guessBodyKind(b.name),
      governing: index === 0,
    }));
  });
}

/** Adds an empty body for the admin to name, for platforms with no list. */
function addBody(): void {
  bodies.value.push({
    identifier: { scheme: "manual", value: String(bodies.value.length + 1) },
    name: "",
    pick: true,
    kind: "council",
    governing: bodies.value.length === 0,
  });
}

/** Adds the place, its bodies and source, then opens it. */
async function create(): Promise<void> {
  await attempt("create", async () => {
    const picked = bodies.value.filter((b) => b.pick);
    const result = await $fetch("/api/admin/jurisdictions", {
      method: "POST",
      body: {
        ...place,
        census: census || undefined,
        enable: enable.value,
        requestIds: requests.value?.map((r) => r.id) ?? [],
        divisionId: place.divisionId || proposedDivision.value,
        source: source.pluginId ? source : null,
        bodies: picked.map((b) => ({
          name: b.name,
          classification: b.kind,
          governing: b.governing,
          scheme: b.identifier.scheme,
          value: b.identifier.value,
        })),
      },
    });
    await navigateTo(
      result.sourceId
        ? `/admin/sources/${result.sourceId}`
        : `/jurisdictions/${result.jurisdictionId}`,
    );
  });
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Add a place' }]"
  />
  <PageHeading title="Add a place">
    <p>
      Name the place, paste the address of its meeting platform, and pick the
      bodies to follow. You can save a place and its bodies without a source.
      Enabling a source starts the first import.
    </p>
  </PageHeading>

  <p><NuxtLink to="/find">Find a place in the national directory</NuxtLink></p>
  <p v-if="entry" class="hint">
    Census listing {{ census }}. Check these details before saving. Only the
    bodies you select will be added.
  </p>
  <section v-if="requests?.length">
    <h2>Requested coverage</h2>
    <p>
      Saving marks the pending requests shown here as handled. Imports remain
      off until you enable a source.
    </p>
    <p>
      Check each suggestion before choosing a platform or adding a public body.
    </p>
    <ul>
      <li v-for="r in requests" :key="r.id">
        <strong>{{ r.body }}</strong> · {{ r.note }}
        <a v-if="r.website" :href="r.website" rel="external noreferrer nofollow"
          >Suggested meeting website</a
        >
      </li>
    </ul>
  </section>
  <div v-if="issues.length" role="alert" class="place-form__problems">
    <h2>Fix these to continue</h2>
    <ul>
      <li v-for="issue in issues" :key="issue">{{ issue }}</li>
    </ul>
  </div>

  <p
    v-if="census && (!entry || !entry.active || entry.jurisdictionId)"
    role="alert"
  >
    This listing is unavailable, dormant or already linked. Choose another
    place.
  </p>
  <form v-else class="place-form" @submit.prevent="create">
    <h2>The place</h2>
    <div class="field-row">
      <div class="field">
        <label :for="`${id}-state`">State</label>
        <select :id="`${id}-state`" v-model="place.state" required>
          <option value="" disabled>Choose a state</option>
          <option v-for="s in states" :key="s.code" :value="s.code">
            {{ s.name }}
          </option>
        </select>
      </div>
      <div class="field">
        <label :for="`${id}-kind`">Kind</label>
        <select :id="`${id}-kind`" v-model="place.classification" required>
          <option v-for="kind in kinds" :key="kind" :value="kind">
            {{ jurisdictionKindLabels[kind] }}
          </option>
        </select>
      </div>
    </div>
    <div class="field">
      <label :for="`${id}-name`">Name</label>
      <input :id="`${id}-name`" v-model="place.name" type="text" required />
    </div>
    <p v-if="act" class="hint">
      Its governing body is presumed subject to the {{ act.name }} ({{
        act.citation
      }}) until someone verifies it.
    </p>
    <div class="field-row">
      <div class="field">
        <label :for="`${id}-zone`">Time zone</label>
        <select :id="`${id}-zone`" v-model="place.timeZone" required>
          <option value="" disabled>Choose a time zone</option>
          <option v-for="zone in usTimeZones" :key="zone" :value="zone">
            {{ zone }}
          </option>
        </select>
      </div>
      <div class="field">
        <label :for="`${id}-url`">Website (optional)</label>
        <input :id="`${id}-url`" v-model="place.url" type="url" />
      </div>
    </div>
    <div class="field">
      <label :for="`${id}-division`">Division ID (optional)</label>
      <p :id="`${id}-division-hint`" class="hint">
        Leave empty to use {{ proposedDivision || "one made from the name" }}.
      </p>
      <input
        :id="`${id}-division`"
        v-model="place.divisionId"
        :aria-describedby="`${id}-division-hint`"
        type="text"
      />
    </div>

    <h2>Its meeting platform</h2>
    <div class="field-row">
      <div class="field">
        <label :for="`${id}-platform`">Address of a meetings page</label>
        <input :id="`${id}-platform`" v-model="platformUrl" type="url" />
      </div>
      <button
        type="button"
        class="button button--secondary"
        :disabled="pending !== ''"
        @click="detect"
      >
        Find the platform
      </button>
    </div>
    <p v-if="detected && detected.length === 0" role="status">
      No plugin knows that address. Choose one below, or write one in the plugin
      editor.
    </p>
    <div class="field-row">
      <div class="field">
        <label :for="`${id}-plugin`">Plugin</label>
        <select :id="`${id}-plugin`" v-model="source.pluginId">
          <option value="">None: add the bodies only</option>
          <option v-for="p in plugins" :key="p.id" :value="p.id">
            {{ p.id }}
          </option>
        </select>
      </div>
      <button
        type="button"
        class="button button--secondary"
        :disabled="!source.pluginId || pending !== ''"
        @click="listBodies"
      >
        List its bodies
      </button>
    </div>
    <div v-if="source.pluginId" class="field">
      <label :for="`${id}-config`">Settings</label>
      <textarea
        :id="`${id}-config`"
        v-model="source.config"
        rows="6"
        spellcheck="false"
      />
    </div>

    <fieldset class="place-form__bodies">
      <legend>Bodies to follow</legend>
      <p v-if="!bodies.length" class="hint">
        List them from the platform above, or add them by hand.
      </p>
      <div
        v-for="(body, index) in bodies"
        :key="`${body.identifier.scheme} ${body.identifier.value}`"
        class="field-row"
        role="group"
        :aria-label="body.name"
      >
        <div class="field field--check">
          <input
            :id="`${id}-pick-${index}`"
            v-model="body.pick"
            type="checkbox"
          />
          <label :for="`${id}-pick-${index}`">Follow</label>
        </div>
        <div class="field">
          <label :for="`${id}-body-${index}`">Name</label>
          <input :id="`${id}-body-${index}`" v-model="body.name" type="text" />
        </div>
        <div class="field">
          <label :for="`${id}-bkind-${index}`">Kind</label>
          <select :id="`${id}-bkind-${index}`" v-model="body.kind">
            <option value="council">Council</option>
            <option value="board">Board</option>
            <option value="commission">Commission</option>
            <option value="committee">Committee</option>
            <option value="subcommittee">Subcommittee</option>
          </select>
        </div>
        <div class="field field--check">
          <input
            :id="`${id}-governing-${index}`"
            v-model="body.governing"
            type="checkbox"
          />
          <label :for="`${id}-governing-${index}`">Governing body</label>
        </div>
      </div>
      <button type="button" class="button button--secondary" @click="addBody">
        Add a body by hand
      </button>
    </fieldset>

    <div v-if="source.pluginId" class="field field--check">
      <input :id="id + '-enable'" v-model="enable" required type="checkbox" />
      <label :for="id + '-enable'"
        >Enable this source and start importing meetings for the selected
        bodies</label
      >
    </div>
    <button type="submit" class="button" :disabled="pending !== ''">
      Add the place
    </button>
  </form>
</template>

<style scoped>
.place-form {
  max-width: 48rem;
}

.field {
  margin-bottom: var(--space-3);
}

.field label {
  display: block;
  margin-bottom: var(--space-1);
  font-weight: var(--weight-strong);
}

.field input:not([type="checkbox"]),
.field select,
.field textarea {
  width: 100%;
}

.field textarea {
  font-family: var(--font-mono);
  font-size: var(--text-sm);
}

.field--check {
  display: flex;
  gap: var(--space-1);
  align-items: center;
}

.field--check label {
  margin: 0;
}

.field--check input {
  width: 1.5rem;
  height: 1.5rem;
}

.field-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: end;
}

.field-row .field {
  flex: 1 1 10rem;
}

.field-row > .button {
  margin-bottom: var(--space-3);
}

.hint {
  margin-bottom: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.place-form__bodies {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-paper);
}

.place-form__problems {
  margin-bottom: var(--space-3);
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.place-form__problems h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}
</style>
