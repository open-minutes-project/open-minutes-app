<script setup lang="ts">
/**
 * Where an AI app asks an admin for access to the MCP server (ADR 0019).
 * Better Auth sends the admin here with a signed copy of the app's request,
 * which goes back unchanged with their answer.
 */
const route = useRoute();
const clientId = computed(() => String(route.query.client_id ?? ""));
const redirectUri = computed(() => String(route.query.redirect_uri ?? ""));

const { data: client, error: loadError } = await useFetch(
  "/api/admin/connections/client",
  { query: { client_id: clientId } },
);

useHead({
  title: "Connect an app",
  meta: [{ name: "robots", content: "noindex" }],
});

const requested = computed(() =>
  String(route.query.scope ?? "")
    .split(" ")
    .filter(Boolean),
);
/** What the app asked for beyond reading public records. */
const extras = computed(() =>
  mcpAccessChoices.filter(
    (c) => c.scope !== "research" && requested.value.includes(c.scope),
  ),
);
const looks = computed(() => extras.value.filter((c) => !c.changes));
const changes = computed(() => extras.value.filter((c) => c.changes));
const allowed = ref<string[]>([]);

const answering = ref<"allow" | "deny" | null>(null);
const failure = ref("");

/**
 * An address's host, or the whole text when it isn't an address.
 * @param address A URL.
 * @returns Such as `claude.ai`.
 */
function hostOf(address: string): string {
  return URL.canParse(address) ? new URL(address).host : address;
}

const publisher = computed(() => hostOf(clientId.value));
const destination = computed(() => {
  const uri = redirectUri.value;
  if (!URL.canParse(uri)) return uri;
  const { hostname, protocol, host } = new URL(uri);
  if (["localhost", "127.0.0.1", "[::1]"].includes(hostname)) {
    return "An app on this computer";
  }
  return protocol === "https:" ? host : `An app that opens ${protocol} links`;
});

/**
 * Sends the admin's answer, then returns to the app.
 * @param accept Whether to let it in.
 * @returns Nothing.
 */
async function answer(accept: boolean): Promise<void> {
  answering.value = accept ? "allow" : "deny";
  failure.value = "";
  try {
    const { url } = await $fetch<{ url: string }>("/api/auth/oauth2/consent", {
      method: "POST",
      body: {
        accept,
        oauth_query: globalThis.location.search.slice(1),
        // Reading public records and staying connected come with any
        // connection; the rest is only what's ticked.
        scope: requested.value
          .filter(
            (s) =>
              s === "research" ||
              s === "offline_access" ||
              allowed.value.includes(s),
          )
          .join(" "),
      },
    });
    globalThis.location.assign(url);
  } catch (caught) {
    const form = secondFactorForm(caught, route.fullPath);
    if (form) {
      await navigateTo(form);
      return;
    }
    failure.value =
      "This request has expired. Go back to the app and connect again.";
    answering.value = null;
  }
}
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: 'Connected apps', to: '/admin/connections' },
      { label: 'Connect an app' },
    ]"
  />
  <PageHeading title="Connect an app" />

  <p v-if="loadError || !client" role="alert" class="problem">
    This request isn't valid. Go back to the app and connect again.
  </p>

  <section v-else class="card request" aria-labelledby="request-heading">
    <h2 id="request-heading">
      {{ client.name || "An app" }} wants to use the admin tools
    </h2>
    <dl class="facts">
      <div>
        <dt>Published by</dt>
        <dd data-testid="connect-publisher">{{ publisher }}</dd>
      </div>
      <div>
        <dt>Returns to</dt>
        <dd>{{ destination }}</dd>
      </div>
    </dl>
    <p>
      If you allow it, the app can search and read what this site publishes,
      like any visitor.
    </p>
    <fieldset v-if="looks.length" class="choices">
      <legend>Also let it see</legend>
      <label v-for="c in looks" :key="c.scope">
        <input v-model="allowed" type="checkbox" :value="c.scope" />
        <span>{{ c.label }}</span>
      </label>
    </fieldset>
    <fieldset v-if="changes.length" class="choices">
      <legend>Also let it ask to</legend>
      <label v-for="c in changes" :key="c.scope">
        <input v-model="allowed" type="checkbox" :value="c.scope" />
        <span>{{ c.label }}</span>
      </label>
      <p>You approve each change on this site before it happens.</p>
    </fieldset>
    <p>
      It can't manage people, change plugin code or see your password. You can
      disconnect it at any time under Connected apps.
    </p>
    <p class="warning">
      Allow this only if you just started connecting an app yourself.
    </p>
    <p v-if="failure" role="alert" class="problem">{{ failure }}</p>
    <div class="actions">
      <button
        type="button"
        class="button"
        :disabled="answering !== null"
        @click="answer(true)"
      >
        {{ answering === "allow" ? "Connecting…" : "Allow" }}
      </button>
      <button
        type="button"
        class="button button--secondary"
        :disabled="answering !== null"
        @click="answer(false)"
      >
        Cancel
      </button>
    </div>
  </section>
</template>

<style scoped>
.request {
  max-width: 44rem;
  overflow-wrap: anywhere;
}

.request h2 {
  margin-top: 0;
}

.choices {
  margin: 0 0 var(--space-3);
  padding: 0;
  border: 0;
}

.choices legend {
  padding: 0;
  font-weight: var(--weight-strong);
}

.choices label {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--space-1);
  align-items: baseline;
  padding-block: 0.375rem;
}

.facts > div {
  display: grid;
  grid-template-columns: minmax(6rem, 10rem) 1fr;
  gap: var(--space-2);
  padding-block: 0.5rem;
  border-bottom: 1px solid var(--color-border);
}

.facts dt {
  color: var(--color-ink-muted);
  font-weight: var(--weight-strong);
}

.facts dd {
  margin: 0;
}

.warning {
  padding: var(--space-2) var(--space-3);
  border: var(--border-strong);
  background: var(--color-highlight);
  color: var(--color-on-highlight);
  font-weight: var(--weight-strong);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.problem {
  padding: var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}
</style>
