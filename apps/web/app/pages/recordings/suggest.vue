<script setup lang="ts">
const route = useRoute();
const { can } = useViewer();
const about = String(route.query.about ?? "");
const { data: target, error: failed } = await useFetch(`/api/targets/${about}`);
if (!target.value || !about.startsWith("body_")) {
  throw createError(pageError(failed.value));
}

const isEdit = computed(() => can("edit"));
const heading = computed(() =>
  isEdit.value ? "Add a recording channel" : "Suggest a recording channel",
);
const { value, error } = useSuggestForm({
  channel:
    "Enter a YouTube address, such as youtube.com/channel/UC… or youtube.com/playlist?list=PL…",
  titleIncludes: "Shorten the title text",
  reason: "Say how you know it's theirs",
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
        If {{ target.label }} posts meeting recordings on YouTube, we can match
        them to meetings and link to them. We never copy the video.
        <template v-if="!isEdit">An admin checks it first.</template>
      </p>
    </PageHeading>
    <form class="card card--form" action="/proposals/channel" method="post">
      <input type="hidden" name="about" :value="target.id" />
      <FormField
        label="YouTube channel or playlist"
        hint="Its address, such as https://www.youtube.com/channel/UC… or https://www.youtube.com/playlist?list=PL…, or its ID. A playlist of just their meetings is best."
        :error="error('channel')"
      >
        <template #default="f">
          <input
            :id="f.id"
            name="channel"
            required
            maxlength="300"
            :value="value('channel')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="Words in every recording's title"
        optional
        hint="When the channel has other bodies' meetings too, such as Planning Commission."
        :error="error('titleIncludes')"
      >
        <template #default="f">
          <input
            :id="f.id"
            name="titleIncludes"
            maxlength="200"
            :value="value('titleIncludes')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="How do you know it's theirs?"
        :optional="isEdit"
        hint="Such as the page on their website that links to it."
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
        {{ isEdit ? "Add channel" : "Send for review" }}
      </button>
    </form>
  </template>
</template>
