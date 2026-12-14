<script setup lang="ts">
interface BodyEditData {
  id: string;
  name: string;
  classification: string;
  description: string | null;
  url: string | null;
  foundingDate: string | null;
  dissolutionDate: string | null;
  parentId: string | null;
  parents: { id: string; name: string }[];
  path: string;
}

interface SavedEdit {
  changed: boolean;
  path: string;
}

const route = useRoute();
const id = computed(() => String(route.params.id));
const { data: body } = await useFetch<BodyEditData>(
  () => `/api/admin/bodies/${id.value}`,
);
if (!body.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Body not found",
    fatal: true,
  });
}

const b = body.value;
const form = reactive({
  name: b.name,
  classification: b.classification,
  description: b.description ?? "",
  url: b.url ?? "",
  foundingDate: b.foundingDate ?? "",
  dissolutionDate: b.dissolutionDate ?? "",
  parentId: b.parentId ?? "",
});
const errors = ref<Record<string, string>>({});
const failure = ref("");
const busy = ref(false);
const errorMessages = computed(() => [
  ...new Set(Object.values(errors.value).filter(Boolean)),
]);

useHead({
  title: () => `Edit body: ${b.name}`,
  meta: [{ name: "robots", content: "noindex" }],
});

/** Saves the body, then opens its canonical page with a status message. */
async function save(): Promise<void> {
  errors.value = {};
  failure.value = "";
  busy.value = true;
  try {
    const saved = await $fetch<SavedEdit>(`/api/admin/bodies/${id.value}`, {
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
        error.data?.statusMessage ?? "The body couldn't be saved.";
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
      { label: b.name, to: b.path },
      { label: 'Edit body' },
    ]"
  />
  <PageHeading title="Edit body" :caption="b.name">
    <p>
      Changes apply at once and are recorded in the audit trail. Identifiers,
      source ownership, import timestamps and memberships stay read-only.
    </p>
  </PageHeading>
  <StatusNotice v-if="failure" title="The body couldn't be saved">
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
            v-for="(label, value) in bodyKindLabels"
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
    <FormField
      label="Parent body"
      optional
      hint="A body cannot be its own parent or choose one of its descendants."
      :error="errors.parentId"
    >
      <template #default="f">
        <select
          :id="f.id"
          v-model="form.parentId"
          name="parentId"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        >
          <option value="">None</option>
          <option
            v-for="parent in b.parents"
            :key="parent.id"
            :value="parent.id"
          >
            {{ parent.name }}
          </option>
        </select>
      </template>
    </FormField>
  </AdminEditForm>
</template>
