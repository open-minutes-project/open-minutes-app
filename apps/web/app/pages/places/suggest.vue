<script setup lang="ts">
const route = useRoute();
const about = String(route.query.about ?? "");
const { data: target } = await useFetch(`/api/targets/${about}`, {
  immediate: about.startsWith("jurisdiction_"),
});
if (about && !target.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Page not found",
    fatal: true,
  });
}

const heading = computed(() =>
  target.value
    ? `Suggest a public body in ${target.value.label}`
    : "Suggest a place",
);
const { value, error } = useSuggestForm({
  name: "Enter its name",
  website: "Enter its website, starting with https://",
  reason: "Tell us where it posts its meetings",
});

useHead({
  title: heading,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <AppBreadcrumbs
    :items="
      target
        ? [
            { label: 'Home', to: '/' },
            { label: target.label, to: target.path },
            { label: heading },
          ]
        : [
            { label: 'Home', to: '/' },
            { label: 'Places', to: '/jurisdictions' },
            { label: heading },
          ]
    "
  />
  <PageHeading :title="heading">
    <p>
      Tell us about a
      {{ target ? "public body that meets here" : "city, county or district" }}
      we don't cover yet. An admin sets each one up, starting with the busiest
      and the best-documented.
    </p>
  </PageHeading>
  <form class="card" action="/proposals/place" method="post">
    <input type="hidden" name="about" :value="target?.id ?? ''" />
    <FormField
      label="Name"
      :hint="
        target
          ? 'Such as Planning Commission.'
          : 'Such as Lake Oswego, Oregon.'
      "
      :error="error('name')"
    >
      <template #default="f">
        <input
          :id="f.id"
          name="name"
          required
          maxlength="300"
          :value="value('name')"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField
      label="Website"
      hint="Where its meetings are posted, if you know."
      :error="error('website')"
    >
      <template #default="f">
        <input
          :id="f.id"
          name="website"
          type="url"
          required
          :value="value('website')"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <FormField
      label="Anything else we should know?"
      hint="Such as where agendas and recordings are posted."
      :error="error('reason')"
    >
      <template #default="f">
        <textarea
          :id="f.id"
          name="reason"
          required
          maxlength="2000"
          :value="value('reason')"
          :aria-invalid="f.invalid"
          :aria-describedby="f.describedby"
        />
      </template>
    </FormField>
    <button type="submit" class="button">Send for review</button>
  </form>
</template>
