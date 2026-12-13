<script setup lang="ts">
const locale = useLocale();
const route = useRoute();
const { can } = useViewer();

const { data: meeting } = await useFetch(
  () => `/api/meetings/${route.params.id}`,
);
if (!meeting.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Meeting not found",
    fatal: true,
  });
}

const m = computed(() => meeting.value!);
const isEdit = computed(() => can("edit"));
const heading = computed(() =>
  isEdit.value ? "Edit meeting details" : "Suggest a change",
);
const date = computed(() =>
  formatMeetingDate(m.value.startAt, m.value.timeZone, locale),
);

// After a failed post the form's values come back in the query.
const q = (name: string): string | undefined =>
  typeof route.query[name] === "string" ? route.query[name] : undefined;
const local = inputDateTime(m.value.startAt, m.value.timeZone);
const values = {
  title: q("title") ?? m.value.title,
  status: q("status") ?? m.value.status,
  date: q("date") ?? local.date,
  time: q("time") ?? local.time,
  location: q("location") ?? m.value.location ?? "",
  reason: q("reason") ?? "",
  evidence: q("evidence") ?? "",
};
const errors = new Set(String(route.query.error ?? "").split(","));
const messages: Record<string, string> = {
  title: "Enter the meeting's title",
  status: "Choose a status",
  date: "Enter the date",
  time: "Enter the time, such as 18:30",
  location: "Shorten the location",
  reason: "Say why, so the reviewer can check it",
  evidence: "Enter a link starting with https://",
};
const error = (field: string) =>
  errors.has(field) ? messages[field] : undefined;

useHead({
  title: () => `${heading.value}: ${m.value.title}, ${date.value}`,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Home', to: '/' },
      { label: `${m.title}, ${date}`, to: m.path },
      { label: heading },
    ]"
  />
  <PageHeading :title="heading" :caption="`${m.title}, ${date}`">
    <p v-if="isEdit">
      Your changes apply at once. Each changed field is marked as corrected, and
      the next import won't overwrite it.
    </p>
    <p v-else>
      Change what's wrong, say how you know, and send it. An admin checks every
      suggestion before it appears on the site.
    </p>
  </PageHeading>

  <form class="card" action="/proposals/meeting" method="post">
    <input type="hidden" name="meeting" :value="m.id" />
    <FormField label="Title" :error="error('title')">
      <template #default="f">
        <input
          :id="f.id"
          name="title"
          :value="values.title"
          required
          maxlength="300"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField label="Status" :error="error('status')">
      <template #default="f">
        <select
          :id="f.id"
          name="status"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        >
          <option
            v-for="(label, value) in meetingStatusLabels"
            :key="value"
            :value="value"
            :selected="value === values.status"
          >
            {{ label }}
          </option>
        </select>
      </template>
    </FormField>
    <div class="when">
      <FormField
        label="Date"
        :hint="`In the meeting's time zone (${m.timeZone}).`"
        :error="error('date')"
      >
        <template #default="f">
          <input
            :id="f.id"
            name="date"
            type="date"
            :value="values.date"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField label="Start time" :error="error('time')">
        <template #default="f">
          <input
            :id="f.id"
            name="time"
            type="time"
            :value="values.time"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
    </div>
    <FormField label="Where" optional :error="error('location')">
      <template #default="f">
        <input
          :id="f.id"
          name="location"
          :value="values.location"
          maxlength="500"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField
      :label="isEdit ? 'Note' : 'Why is this right?'"
      :optional="isEdit"
      hint="Shown publicly beside the correction."
      :error="error('reason')"
    >
      <template #default="f">
        <textarea
          :id="f.id"
          name="reason"
          maxlength="2000"
          :required="!isEdit"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
          :value="values.reason"
        />
      </template>
    </FormField>
    <FormField
      label="Where can this be seen?"
      optional
      hint="A link to the government's own page, agenda or notice, starting with https://."
      :error="error('evidence')"
    >
      <template #default="f">
        <input
          :id="f.id"
          name="evidence"
          type="url"
          :value="values.evidence"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <button type="submit" class="button">
      {{ isEdit ? "Save changes" : "Send for review" }}
    </button>
  </form>
</template>

<style scoped>
.when {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
}
</style>
