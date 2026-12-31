<script setup lang="ts">
import { vKeepEntered } from "~/utils/keep-entered";

const route = useRoute();
const { can } = useViewer();
const { data: link, error: failed } = await useFetch(
  `/api/links/${encodeURIComponent(String(route.query.record ?? ""))}`,
);
if (!link.value) {
  throw createError(pageError(failed.value));
}

const isEdit = computed(() => can("edit"));
const heading = computed(() =>
  isEdit.value ? "Fix a wrong link" : "Report a wrong link",
);
/** What the record is called on the meeting's page. */
const record = computed(() => {
  const { type, stage, title } = link.value!;
  const label = artifactLabel(type, stage);
  return type === "attachment" && title ? title : label;
});
const { value, error } = useSuggestForm({
  problem: "Choose what's wrong",
  url: "Enter the web address, starting with https://",
  same: "That's the address we have now. Enter a different one",
  note: "Say what's wrong, or give the right address",
});
const overLimit = computed(() => Boolean(error("limit")));

useHead({
  title: () => `${heading.value}: ${link.value?.meeting.label}`,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="link">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: link.meeting.label, to: link.meeting.path },
        { label: heading },
      ]"
    />
    <PageHeading :title="heading" :caption="link.meeting.label">
      <p v-if="!isEdit">
        An admin checks every report before the link changes. Nothing you send
        is shown on the site until then.
      </p>
    </PageHeading>
    <StatusNotice v-if="overLimit" title="You've reached the limit for now">
      <p>
        Your report wasn't sent. You can send more tomorrow, or once an admin
        has checked the ones that are waiting.
      </p>
    </StatusNotice>
    <form
      v-keep-entered
      class="card card--form"
      action="/proposals/link"
      method="post"
    >
      <input type="hidden" name="record" :value="link.artifactId" />
      <dl class="wrong">
        <dt>Record</dt>
        <dd>{{ record }}</dd>
        <dt>Link now</dt>
        <dd>
          <a :href="link.url" rel="external noopener">{{ link.url }}</a>
        </dd>
      </dl>
      <FormField label="What's wrong with it?" :error="error('problem')">
        <template #default="f">
          <select
            :id="f.id"
            name="problem"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          >
            <option value="">Choose one</option>
            <option
              v-for="(label, key) in linkProblemLabels"
              :key="key"
              :value="key"
              :selected="value('problem') === key"
            >
              {{ label }}
            </option>
          </select>
        </template>
      </FormField>
      <FormField
        label="Right web address"
        :optional="!isEdit"
        hint="If you know where the right record is, copy its address from your browser."
        :error="error('same') ?? error('url')"
      >
        <template #default="f">
          <input
            :id="f.id"
            name="url"
            type="url"
            maxlength="2000"
            autocomplete="off"
            :required="isEdit"
            :value="value('url')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="Anything else?"
        optional
        hint="Plain text. Only admins see it, so leave out other people's names."
        :error="error('note')"
      >
        <template #default="f">
          <textarea
            :id="f.id"
            name="note"
            maxlength="2000"
            :value="value('note')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <button type="submit" class="button">
        {{ isEdit ? "Save link" : "Send for review" }}
      </button>
    </form>
  </template>
</template>

<style scoped>
.wrong {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-3);
  margin-top: 0;
}

.wrong dt {
  font-weight: var(--weight-strong);
}

.wrong dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
