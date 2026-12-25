<script setup lang="ts">
definePageMeta({ key: (route) => route.fullPath });
const census = String(useRoute().query.census ?? "");
const { data: entry, error: lookupError } = await useFetch("/api/tracking", {
  query: { census },
});
if (!entry.value) {
  throw createError({
    statusCode: lookupError.value?.statusCode ?? 404,
    statusMessage: "Could not open this listing",
    fatal: true,
  });
}
const { error } = useSuggestForm({
  body: "Enter the name of a public body, up to 200 characters",
  website: "Enter an address starting with https:// or leave this blank",
  note: "Use up to 1,000 characters",
});
useHead({
  title: "Request tracking",
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="entry">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        {
          label: 'Find a place',
          to:
            '/find?state=' +
            entry.state +
            '&q=' +
            encodeURIComponent(entry.name),
        },
        { label: 'Request tracking' },
      ]"
    />
    <PageHeading title="Request tracking">
      <p>
        <strong
          >{{ directoryLabel(entry.name) }},
          {{ stateNames.get(entry.state) }}</strong
        >
      </p>
      <p>
        {{ jurisdictionKindLabels[entry.kind]
        }}<template v-if="entry.area">
          · {{ directoryLabel(entry.area) }} area</template
        >
      </p>
    </PageHeading>

    <p v-if="entry.pending">
      Your request is waiting for review.
      <NuxtLink to="/account#suggestions"
        >View or withdraw your request</NuxtLink
      >
    </p>
    <p v-else-if="!entry.active || entry.tracking">
      This listing no longer accepts requests.
      <NuxtLink
        v-if="entry.jurisdictionId"
        :to="'/jurisdictions/' + entry.jurisdictionId"
        >View this place</NuxtLink
      >
      <NuxtLink v-else to="/find">Find another place</NuxtLink>
    </p>
    <form
      v-else
      class="card request"
      action="/proposals/tracking"
      method="post"
    >
      <input type="hidden" name="census" :value="entry.censusId" />
      <p>
        Tell us whose meetings you want to follow. An admin will review your
        request. Tracking starts only after someone verifies and enables a
        source.
      </p>
      <FormField
        label="Public body"
        hint="For example, City Council or School Board."
        :error="error('body')"
      >
        <template #default="f">
          <input
            :id="f.id"
            name="body"
            required
            maxlength="200"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="Meeting website"
        optional
        hint="A link to agendas or minutes, starting with https://"
        :error="error('website')"
      >
        <template #default="f">
          <input
            :id="f.id"
            type="url"
            name="website"
            maxlength="1000"
            pattern="https://.+"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <FormField
        label="Note for the reviewer"
        optional
        hint="Anything that helps identify the records. Leave out personal details."
        :error="error('note')"
      >
        <template #default="f">
          <textarea
            :id="f.id"
            name="note"
            rows="3"
            maxlength="1000"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <button type="submit" class="button">Send for review</button>
    </form>
  </template>
</template>

<style scoped>
.request {
  max-width: 42rem;
  padding: clamp(1rem, 4vw, 2rem);
}
</style>
