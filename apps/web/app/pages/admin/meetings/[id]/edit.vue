<script setup lang="ts">
import { usTimeZones } from "@pma/legal";

interface MeetingEditData {
  id: string;
  title: string;
  status: string;
  startAt: string;
  startTimeUnknown: boolean;
  endAt: string | null;
  timeZone: string;
  location: string | null;
  closed: boolean;
  url: string | null;
  path: string;
}

interface SavedEdit {
  changed: boolean;
  path: string;
}

const route = useRoute();
const id = computed(() => String(route.params.id));
const { data: meeting } = await useFetch<MeetingEditData>(
  () => `/api/admin/meetings/${id.value}`,
);
if (!meeting.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Meeting not found",
    fatal: true,
  });
}

const m = meeting.value;
const start = inputDateTime(m.startAt, m.timeZone);
const end = m.endAt
  ? inputDateTime(m.endAt, m.timeZone)
  : { date: "", time: "" };
const form = reactive({
  title: m.title,
  status: m.status,
  timeZone: m.timeZone,
  date: start.date,
  time: start.time,
  endDate: end.date,
  endTime: end.time,
  location: m.location ?? "",
  closed: m.closed,
  url: m.url ?? "",
});
const errors = ref<Record<string, string>>({});
const failure = ref("");
const busy = ref(false);
const errorMessages = computed(() => [
  ...new Set(Object.values(errors.value).filter(Boolean)),
]);
const timeZones = computed(() =>
  usTimeZones.includes(form.timeZone)
    ? [...usTimeZones]
    : [form.timeZone, ...usTimeZones],
);

useHead({
  title: () => `Edit meeting: ${m.title}`,
  meta: [{ name: "robots", content: "noindex" }],
});

/** Saves the meeting, then opens its canonical page with a status message. */
async function save(): Promise<void> {
  errors.value = {};
  failure.value = "";
  busy.value = true;
  try {
    const saved = await $fetch<SavedEdit>(`/api/admin/meetings/${id.value}`, {
      method: "PUT",
      body: form,
    });
    await navigateTo({
      path: saved.path,
      query: { changed: saved.changed ? "edited" : "unchanged" },
    });
  } catch (caught) {
    const error = caught as {
      data?: {
        statusMessage?: string;
        data?: { errors?: Record<string, string> };
      };
    };
    if (error.data?.data?.errors) {
      errors.value = error.data.data.errors;
    } else {
      failure.value =
        error.data?.statusMessage ?? "The meeting couldn't be saved.";
    }
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Admin', to: '/admin' },
      { label: m.title, to: m.path },
      { label: 'Edit meeting' },
    ]"
  />
  <PageHeading title="Edit meeting" :caption="m.title">
    <p>
      Changes apply at once. Each changed field is recorded in the meeting's
      history and locked so a later import won't overwrite it.
    </p>
  </PageHeading>
  <StatusNotice v-if="failure" title="The meeting couldn't be saved">
    <p>{{ failure }}</p>
  </StatusNotice>
  <AdminEditForm :errors="errorMessages" :busy="busy" @submit="save">
    <FormField label="Title" :error="errors.title">
      <template #default="f">
        <input
          :id="f.id"
          v-model="form.title"
          name="title"
          required
          maxlength="300"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField label="Status" :error="errors.status">
      <template #default="f">
        <select
          :id="f.id"
          v-model="form.status"
          name="status"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        >
          <option
            v-for="(label, value) in meetingStatusLabels"
            :key="value"
            :value="value"
          >
            {{ label }}
          </option>
        </select>
      </template>
    </FormField>
    <FormField
      label="Time zone"
      hint="The start and end times below are entered in this time zone."
      :error="errors.timeZone"
    >
      <template #default="f">
        <select
          :id="f.id"
          v-model="form.timeZone"
          name="timeZone"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        >
          <option v-for="zone in timeZones" :key="zone" :value="zone">
            {{ zone }}
          </option>
        </select>
      </template>
    </FormField>
    <div class="datetime">
      <FormField label="Start date" :error="errors.date">
        <template #default="f">
          <input
            :id="f.id"
            v-model="form.date"
            name="date"
            type="date"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="Start time"
        :hint="unknownStartHint(m.startTimeUnknown)"
        :error="errors.time"
      >
        <template #default="f">
          <input
            :id="f.id"
            v-model="form.time"
            name="time"
            type="time"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
    </div>
    <div class="datetime">
      <FormField
        label="End date"
        optional
        hint="Leave both end fields empty if the end time is unknown."
        :error="errors.endDate"
      >
        <template #default="f">
          <input
            :id="f.id"
            v-model="form.endDate"
            name="endDate"
            type="date"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField label="End time" optional :error="errors.endTime">
        <template #default="f">
          <input
            :id="f.id"
            v-model="form.endTime"
            name="endTime"
            type="time"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
    </div>
    <FormField label="Where" optional :error="errors.location">
      <template #default="f">
        <input
          :id="f.id"
          v-model="form.location"
          name="location"
          maxlength="500"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField
      label="Closed to the public"
      hint="Mark a meeting, or the public portion of one, that the public may not attend."
      :error="errors.closed"
    >
      <template #default="f">
        <input
          :id="f.id"
          v-model="form.closed"
          name="closed"
          type="checkbox"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField
      label="Official page URL"
      optional
      hint="The public body's own page for this meeting, starting with http:// or https://."
      :error="errors.url"
    >
      <template #default="f">
        <input
          :id="f.id"
          v-model="form.url"
          name="url"
          type="url"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
  </AdminEditForm>
</template>

<style scoped>
.datetime {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--space-3);
}
</style>
