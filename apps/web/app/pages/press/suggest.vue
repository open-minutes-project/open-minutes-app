<script setup lang="ts">
const route = useRoute();
const { can } = useViewer();
const about = computed(() => String(route.query.about ?? ""));
const { data: target } = await useFetch(() => `/api/targets/${about.value}`);
if (!target.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Page not found",
    fatal: true,
  });
}

const isEdit = computed(() => can("edit"));
const heading = computed(() =>
  isEdit.value ? "Add a news article" : "Suggest a news article",
);
const q = (name: string): string =>
  typeof route.query[name] === "string" ? route.query[name] : "";
const errors = new Set(String(route.query.error ?? "").split(","));
const messages: Record<string, string> = {
  url: "Enter the article's web address, starting with https://",
  headline: "Enter the headline",
  outlet: "Enter the newspaper, station or site",
  author: "Shorten the author",
  publishedOn: "Enter the date it was published",
  archiveUrl: "Enter a web address, starting with https://",
};
const error = (field: string) =>
  errors.has(field) ? messages[field] : undefined;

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
        News coverage is listed apart from government records. We link to the
        article and never copy it.
        <template v-if="!isEdit">An admin checks it first.</template>
      </p>
    </PageHeading>
    <form class="card" action="/proposals/press" method="post">
      <input type="hidden" name="about" :value="target.id" />
      <FormField label="Web address" :error="error('url')">
        <template #default="f">
          <input
            :id="f.id"
            name="url"
            type="url"
            required
            :value="q('url')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField label="Headline" :error="error('headline')">
        <template #default="f">
          <input
            :id="f.id"
            name="headline"
            required
            maxlength="500"
            :value="q('headline')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="Published by"
        hint="Such as the newspaper, station or site."
        :error="error('outlet')"
      >
        <template #default="f">
          <input
            :id="f.id"
            name="outlet"
            required
            maxlength="200"
            :value="q('outlet')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField label="Author" optional :error="error('author')">
        <template #default="f">
          <input
            :id="f.id"
            name="author"
            maxlength="200"
            :value="q('author')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField label="Date published" :error="error('publishedOn')">
        <template #default="f">
          <input
            :id="f.id"
            name="publishedOn"
            type="date"
            required
            :value="q('publishedOn')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="Archived copy"
        optional
        hint="A copy at the Internet Archive or similar, for when the article moves or goes behind a paywall."
        :error="error('archiveUrl')"
      >
        <template #default="f">
          <input
            :id="f.id"
            name="archiveUrl"
            type="url"
            :value="q('archiveUrl')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <button type="submit" class="button">
        {{ isEdit ? "Add article" : "Send for review" }}
      </button>
    </form>
  </template>
</template>
