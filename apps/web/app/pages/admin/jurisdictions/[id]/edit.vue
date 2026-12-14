<script setup lang="ts">
import { usTimeZones } from "@pma/legal";

interface JurisdictionEditData {
  id: string;
  name: string;
  classification: string;
  description: string | null;
  url: string | null;
  timeZone: string;
  foundingDate: string | null;
  dissolutionDate: string | null;
  path: string;
}

interface SavedEdit {
  changed: boolean;
  path: string;
}

const route = useRoute();
const id = computed(() => String(route.params.id));
const { data: jurisdiction } = await useFetch<JurisdictionEditData>(
  () => `/api/admin/jurisdictions/${id.value}`,
);
if (!jurisdiction.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Place not found",
    fatal: true,
  });
}

const j = jurisdiction.value;
const form = reactive({
  name: j.name,
  classification: j.classification,
  description: j.description ?? "",
  url: j.url ?? "",
  timeZone: j.timeZone,
  foundingDate: j.foundingDate ?? "",
  dissolutionDate: j.dissolutionDate ?? "",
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
  title: () => `Edit place: ${j.name}`,
  meta: [{ name: "robots", content: "noindex" }],
});

/** Saves the place, then opens its canonical page with a status message. */
async function save(): Promise<void> {
  errors.value = {};
  failure.value = "";
  busy.value = true;
  try {
    const saved = await $fetch<SavedEdit>(
      `/api/admin/jurisdictions/${id.value}`,
      { method: "PUT", body: form },
    );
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
        error.data?.statusMessage ?? "The place couldn't be saved.";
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
      { label: j.name, to: j.path },
      { label: 'Edit place' },
    ]"
  />
  <PageHeading title="Edit place" :caption="j.name">
    <p>
      Changes apply at once and are recorded in the audit trail. The area and
      identifiers stay read-only.
    </p>
  </PageHeading>
  <StatusNotice v-if="failure" title="The place couldn't be saved">
    <p>{{ failure }}</p>
  </StatusNotice>
  <AdminEditForm :errors="errorMessages" :busy="busy" @submit="save">
    <FormField label="Name" :error="errors.name">
      <template #default="f">
        <input
          :id="f.id"
          v-model="form.name"
          name="name"
          required
          maxlength="300"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField label="Type" :error="errors.classification">
      <template #default="f">
        <select
          :id="f.id"
          v-model="form.classification"
          name="classification"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        >
          <option
            v-for="(label, value) in jurisdictionKindLabels"
            :key="value"
            :value="value"
          >
            {{ label }}
          </option>
        </select>
      </template>
    </FormField>
    <FormField label="Description" optional :error="errors.description">
      <template #default="f">
        <textarea
          :id="f.id"
          v-model="form.description"
          name="description"
          maxlength="5000"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField
      label="Official website"
      optional
      hint="Starting with http:// or https://."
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
    <FormField label="Time zone" :error="errors.timeZone">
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
    <FormField
      label="Founded date"
      optional
      hint="Use YYYY, YYYY-MM, or YYYY-MM-DD."
      :error="errors.foundingDate"
    >
      <template #default="f">
        <input
          :id="f.id"
          v-model="form.foundingDate"
          name="foundingDate"
          placeholder="YYYY-MM-DD"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField
      label="Dissolved date"
      optional
      hint="Use YYYY, YYYY-MM, or YYYY-MM-DD."
      :error="errors.dissolutionDate"
    >
      <template #default="f">
        <input
          :id="f.id"
          v-model="form.dissolutionDate"
          name="dissolutionDate"
          placeholder="YYYY-MM-DD"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
  </AdminEditForm>
</template>
