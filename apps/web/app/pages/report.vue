<script setup lang="ts">
const route = useRoute();
const about = computed(() => String(route.query.about ?? ""));
const { data: target } = await useFetch(() => `/api/targets/${about.value}`);
if (!target.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Page not found",
    fatal: true,
  });
}

useHead({
  title: () => `Report a problem: ${target.value?.label}`,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="target">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: target.label, to: target.path },
        { label: 'Report a problem' },
      ]"
    />
    <PageHeading title="Report a problem" :caption="target.label">
      <p>
        Tell us what's wrong on this page, such as a wrong date, a broken link
        or a missing record. An admin reads every report.
      </p>
    </PageHeading>
    <form class="card" action="/proposals/report" method="post">
      <input type="hidden" name="about" :value="target.id" />
      <FormField
        label="What's wrong?"
        hint="Plain text. Include a link to where the right information is, if you have one."
        :error="
          route.query.error === 'note' ? 'Describe the problem' : undefined
        "
      >
        <template #default="f">
          <textarea
            :id="f.id"
            name="note"
            maxlength="2000"
            required
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <button type="submit" class="button">Send report</button>
    </form>
  </template>
</template>
