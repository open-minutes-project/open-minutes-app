<script setup lang="ts">
import { ocdDivisionId, stateTimeZones, states, usTimeZones } from "@pma/legal";
import type { BodyListing } from "@pma/plugins";

useHead({
  title: "Add a government",
  meta: [{ name: "robots", content: "noindex" }],
});

const { data: plugins } = await useFetch("/api/admin/plugins", {
  default: () => [],
});

const kinds = [
  ["city", "City, town or village"],
  ["county", "County"],
  ["school_district", "School district"],
  ["special_district", "Special district"],
  ["township", "Township"],
  ["regional", "Regional government"],
  ["tribal", "Tribal government"],
  ["state", "State"],
] as const;

const id = useId();
const place = reactive({
  state: "",
  classification: "city",
  name: "",
  divisionId: "",
  timeZone: "",
  url: "",
});
const platformUrl = ref("");
const source = reactive({ pluginId: "", config: "{}" });
const detected = ref<
  { pluginId: string; config: Record<string, unknown> }[] | null
>(null);
const bodies = ref<
  (BodyListing & { pick: boolean; kind: BodyKind; governing: boolean })[]
>([]);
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
 * Settings for a plugin, with the government's time zone where the plugin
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
    const found = await $fetch("/api/admin/governments/detect", {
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
    const result = await $fetch("/api/admin/governments/bodies", {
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
      pick: true,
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

/** Adds the government, its bodies and source, then opens it. */
async function create(): Promise<void> {
  await attempt("create", async () => {
    const picked = bodies.value.filter((b) => b.pick);
    const result = await $fetch("/api/admin/governments", {
      method: "POST",
      body: {
        ...place,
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
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Add a government' }]"
  />
  <PageHeading title="Add a government">
    <p>
      Name the government, paste the address of its meeting platform, and pick
      the bodies to follow. The bodies, a source that imports their meetings,
      and a first import are set up together.
    </p>
  </PageHeading>

  <div v-if="issues.length" role="alert" class="gov-form__problems">
    <h2>Fix these to continue</h2>
    <ul>
      <li v-for="issue in issues" :key="issue">{{ issue }}</li>
    </ul>
  </div>

  <form class="gov-form" @submit.prevent="create">
    <h2>The government</h2>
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
          <option v-for="[value, label] in kinds" :key="value" :value="value">
            {{ label }}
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

    <fieldset class="gov-form__bodies">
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
            :id="`${id}-gov-${index}`"
            v-model="body.governing"
            type="checkbox"
          />
          <label :for="`${id}-gov-${index}`">Governing body</label>
        </div>
      </div>
      <button type="button" class="button button--secondary" @click="addBody">
        Add a body by hand
      </button>
    </fieldset>

    <button type="submit" class="button" :disabled="pending !== ''">
      Add the government
    </button>
  </form>
</template>

<style scoped>
.gov-form {
  max-width: 48rem;
}

.field {
  margin-bottom: var(--space-3);
}

.field label {
  display: block;
  margin-bottom: var(--space-1);
  font-weight: 700;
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

.gov-form__bodies {
  margin: 0 0 var(--space-3);
  padding: var(--space-2) var(--space-3) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
  background: var(--color-paper);
}

.gov-form__problems {
  margin-bottom: var(--space-3);
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}

.gov-form__problems h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}
</style>
