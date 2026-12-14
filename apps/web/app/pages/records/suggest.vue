<script setup lang="ts">
const route = useRoute();
const { can } = useViewer();
const about = String(route.query.about ?? "");
const { data: target } = await useFetch(`/api/targets/${about}`);
if (!target.value || !about.startsWith("meeting_")) {
  throw createError({
    statusCode: 404,
    statusMessage: "Page not found",
    fatal: true,
  });
}

const isEdit = computed(() => can("edit"));
const heading = computed(() =>
  isEdit.value ? "Add a missing record" : "Suggest a missing record",
);
const { value, error } = useSuggestForm({
  type: "Choose what it is",
  url: "Enter the web address, starting with https://",
  reason: "Say where you found it",
});

useHead({
  title: () => `${heading.value}: ${target.value?.label}`,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="target">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: target.label, to: target.path },
        { label: heading },
      ]"
    />
    <PageHeading :title="heading" :caption="target.label">
      <p>
        Know where this meeting's agenda, packet, minutes or recording is
        posted? Add its link. We link to recordings and never copy them.
        <template v-if="!isEdit">An admin checks it first.</template>
      </p>
    </PageHeading>
    <form class="card" action="/proposals/record" method="post">
      <input type="hidden" name="about" :value="target.id" />
      <FormField label="What is it?" :error="error('type')">
        <template #default="f">
          <select
            :id="f.id"
            name="type"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          >
            <option
              v-for="t in linkableRecordTypes"
              :key="t"
              :value="t"
              :selected="value('type') === t"
            >
              {{ artifactTypeLabels[t] }}
            </option>
          </select>
        </template>
      </FormField>
      <FormField label="Web address" :error="error('url')">
        <template #default="f">
          <input
            :id="f.id"
            name="url"
            type="url"
            required
            :value="value('url')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="Where did you find it?"
        :optional="isEdit"
        hint="Such as the page on the government's website that links to it."
        :error="error('reason')"
      >
        <template #default="f">
          <textarea
            :id="f.id"
            name="reason"
            maxlength="2000"
            :required="!isEdit"
            :value="value('reason')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <button type="submit" class="button">
        {{ isEdit ? "Add record" : "Send for review" }}
      </button>
    </form>
  </template>
</template>
