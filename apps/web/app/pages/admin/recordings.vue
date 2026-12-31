<script setup lang="ts">
const adminTime = useAdminTime();
const [{ data: channels, refresh }, { data: bodyGroups }] = await Promise.all([
  useFetch("/api/admin/recordings", { default: () => [] }),
  useFetch("/api/search/bodies", { default: () => [] }),
]);

useHead({
  title: "Recording channels",
  meta: [{ name: "robots", content: "noindex" }],
});

const id = useId();
const form = reactive({
  bodyId: "",
  channelId: "",
  titleIncludes: "Board Meeting",
  lookbackDays: 60,
});
const issues = ref<string[]>([]);
const message = ref("");

const columns = [
  { key: "bodyName", label: "Body" },
  { key: "channelId", label: "YouTube channel or playlist" },
  { key: "titleIncludes", label: "Titles contain" },
  { key: "lastCheckedAt", label: "Last checked" },
  { key: "actions", label: "Actions" },
];

/** Adds the channel; on problems, lists them. */
async function add(): Promise<void> {
  issues.value = [];
  message.value = "";
  try {
    await $fetch("/api/admin/recordings", { method: "POST", body: form });
    message.value = "Added. The next import round checks it.";
    form.channelId = "";
    await refresh();
  } catch (caught) {
    const body = (caught as { data?: { data?: { issues?: string[] } } }).data;
    issues.value = body?.data?.issues ?? ["The channel couldn't be added."];
  }
}

/**
 * Removes a channel.
 * @param channelId The channel row's ID.
 */
async function remove(channelId: string): Promise<void> {
  await $fetch(`/api/admin/recordings/${channelId}`, { method: "DELETE" });
  message.value = "Removed. Recordings it linked stay.";
  await refresh();
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Recording channels' }]"
  />
  <PageHeading title="Recording channels">
    <p>
      Where a body posts meeting recordings that its meeting platform doesn't
      link. After each import round, the newest uploads are matched to the
      body's recent meetings by the date in the title, or by upload time, and
      linked as each meeting's video. Video is never copied.
    </p>
  </PageHeading>
  <p v-if="message" role="status">{{ message }}</p>

  <DataTable
    v-if="channels.length"
    caption="Recording channels"
    :columns="columns"
    :rows="channels"
    row-key="id"
    row-header="bodyName"
  >
    <template #cell-channelId="{ row }">
      <a :href="youtubeSourceUrl(row.channelId)">
        {{ row.channelId }}
      </a>
    </template>
    <template #cell-lastCheckedAt="{ row }">
      {{ row.lastCheckedAt ? adminTime(row.lastCheckedAt) : "Not yet" }}
      <template v-if="row.lastError">
        <br /><AppTag tone="red">Failed</AppTag> {{ row.lastError }}
      </template>
    </template>
    <template #cell-actions="{ row }">
      <button
        type="button"
        class="button button--secondary"
        @click="remove(row.id)"
      >
        Remove<span class="visually-hidden"> {{ row.bodyName }}'s channel</span>
      </button>
    </template>
  </DataTable>
  <p v-else>No body has a recording channel yet.</p>

  <h2>Add a channel</h2>
  <form class="channel-form" @submit.prevent="add">
    <div v-if="issues.length" role="alert" class="channel-form__problems">
      <ul>
        <li v-for="issue in issues" :key="issue">{{ issue }}</li>
      </ul>
    </div>
    <div class="field">
      <label :for="`${id}-body`">Body</label>
      <select :id="`${id}-body`" v-model="form.bodyId" required>
        <option value="" disabled>Choose a body</option>
        <optgroup v-for="j in bodyGroups" :key="j.id" :label="j.name">
          <option v-for="b in j.bodies" :key="b.id" :value="b.id">
            {{ b.name }}
          </option>
        </optgroup>
      </select>
    </div>
    <div class="field">
      <label :for="`${id}-channel`">YouTube channel or playlist</label>
      <p :id="`${id}-channel-hint`" class="hint">
        Its address, or its ID starting UC or PL. Use a playlist when the
        channel posts a lot besides meetings: only the 15 newest uploads are
        checked. The playlist's newest videos must come first.
      </p>
      <input
        :id="`${id}-channel`"
        v-model="form.channelId"
        :aria-describedby="`${id}-channel-hint`"
        type="text"
        required
      />
    </div>
    <div class="field">
      <label :for="`${id}-title`">Every recording's title contains</label>
      <input
        :id="`${id}-title`"
        v-model="form.titleIncludes"
        type="text"
        required
      />
    </div>
    <div class="field">
      <label :for="`${id}-days`">Match meetings from the last (days)</label>
      <input
        :id="`${id}-days`"
        v-model.number="form.lookbackDays"
        type="number"
        min="1"
        max="365"
        required
      />
    </div>
    <button type="submit" class="button">Add channel</button>
  </form>
</template>

<style scoped>
.channel-form {
  max-width: 36rem;
}

.field {
  margin-bottom: var(--space-3);
}

.field label {
  display: block;
  margin-bottom: var(--space-1);
  font-weight: var(--weight-strong);
}

.field input,
.field select {
  width: 100%;
}

.hint {
  margin-bottom: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.channel-form__problems {
  margin-bottom: var(--space-3);
  padding: var(--space-1) var(--space-2);
  border-left: 0.25rem solid var(--tag-red-fg);
  background: var(--tag-red-bg);
  color: var(--tag-red-fg);
}
</style>
