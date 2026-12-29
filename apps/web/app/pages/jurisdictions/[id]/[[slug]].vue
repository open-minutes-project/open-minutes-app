<script setup lang="ts">
const locale = useLocale();
const route = useRoute();

const { data: jurisdiction, error: failed } = await useFetch(
  () => `/api/jurisdictions/${route.params.id}`,
);

if (!jurisdiction.value) {
  throw createError(pageError(failed.value));
}

// IDs are permanent; the slug follows the current name. Send old or missing
// slugs to the canonical URL.
if (route.path !== jurisdiction.value.path) {
  await navigateTo(jurisdiction.value.path, {
    redirectCode: 301,
    replace: true,
  });
}

/**
 * Adds the state to a place's name, unless the name already has it.
 * @param name The place or area.
 * @returns Such as "City of Portland, Oregon".
 */
function inState(name: string): string {
  const state = jurisdiction.value?.state;
  return state && !name.includes(state) ? `${name}, ${state}` : name;
}

useHead({
  title: () =>
    jurisdiction.value ? inState(jurisdiction.value.name) : "Place",
});

const { siteUrl } = useRuntimeConfig().public;
const description = computed(() => {
  const j = jurisdiction.value!;
  const name = inState(j.name);
  if (!j.description) {
    return `Public bodies of ${name} and their meetings: agendas, minutes, recordings and transcripts.`;
  }
  return j.state && !j.description.includes(j.state)
    ? `${name}. ${j.description}`
    : j.description;
});
useSeoMeta({ description, ogDescription: description });
useStructuredData(() => {
  const j = jurisdiction.value!;
  return {
    "@type": "AdministrativeArea",
    name: j.name,
    description: description.value,
    url: `${siteUrl}${j.path}`,
    sameAs: j.url ?? undefined,
  };
});

/** What isn't said beside the title. */
const details = computed(() => {
  const j = jurisdiction.value!;
  return [
    { label: "Area", value: inState(j.division.name) },
    {
      label: "Founded",
      value: j.foundingDate ? formatDate(j.foundingDate, locale) : null,
    },
    {
      label: "Dissolved",
      value: j.dissolutionDate ? formatDate(j.dissolutionDate, locale) : null,
    },
  ];
});

const current = computed(() =>
  jurisdiction.value!.bodies.filter((b) => !b.dissolutionDate),
);
const dissolved = computed(() =>
  jurisdiction.value!.bodies.filter((b) => b.dissolutionDate),
);
/** The meeting marked in yellow: the next one, or else the latest. */
const highlightId = computed(() => {
  const { upcoming, recent } = jurisdiction.value!;
  return (upcoming.find((m) => m.status === "scheduled") ?? recent[0])?.id;
});
</script>

<template>
  <template v-if="jurisdiction">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Places', to: '/find' },
        { label: jurisdiction.name },
      ]"
    />
    <PageHeading
      :title="jurisdiction.name"
      :caption="jurisdictionKindLabels[jurisdiction.classification]"
    >
      <p v-if="jurisdiction.description">{{ jurisdiction.description }}</p>
      <p v-if="jurisdiction.url">
        <ExternalDocumentLink
          :href="jurisdiction.url"
          label="Official website"
        />
      </p>
    </PageHeading>

    <ChangedNotice />

    <div class="place-page">
      <div v-if="jurisdiction.bodies.length" class="place-page__meetings">
        <section aria-labelledby="coming-up">
          <h2 id="coming-up">Coming up</h2>
          <MeetingEntries
            v-if="jurisdiction.upcoming.length"
            :meetings="jurisdiction.upcoming"
            :highlight-id="highlightId"
            highlight-label="Next meeting"
          />
          <p v-else>No upcoming meetings are known.</p>
        </section>
        <section v-if="jurisdiction.recent.length" aria-labelledby="latest">
          <h2 id="latest">Latest</h2>
          <MeetingEntries
            :meetings="jurisdiction.recent"
            :highlight-id="highlightId"
          />
        </section>
      </div>

      <section class="place-page__bodies" aria-labelledby="who-meets">
        <h2 id="who-meets">Who meets here</h2>
        <BodyList
          v-if="current.length"
          :bodies="current"
          label="Who meets here"
        />
        <p v-else-if="dissolved.length">
          None of the public bodies we follow here still meet.
        </p>
        <p v-else>We don't follow any of its public bodies yet.</p>
        <details v-if="dissolved.length" class="place-page__dissolved">
          <summary>No longer meeting ({{ dissolved.length }})</summary>
          <BodyList :bodies="dissolved" label="No longer meeting" />
        </details>
      </section>

      <section class="place-page__about" aria-labelledby="about">
        <h2 id="about">About</h2>
        <DetailList :items="details" />
      </section>
    </div>

    <AdminControls :about="jurisdiction.id" kind="place" />
    <ContributeLinks :about="jurisdiction.id" kind="place" />
  </template>
</template>

<style scoped>
.place-page {
  display: grid;
  gap: var(--space-4) var(--space-5);
  margin-bottom: var(--space-4);
}

.place-page > * {
  min-width: 0;
}

.place-page h2 {
  margin: 0 0 var(--space-1);
}

.place-page__meetings {
  display: grid;
  gap: var(--space-4);
  align-content: start;
}

.place-page__dissolved summary {
  width: fit-content;
  min-height: 1.5rem;
  margin-bottom: var(--space-1);
  font-weight: var(--weight-label);
  cursor: pointer;
}

@media (min-width: 60rem) {
  .place-page {
    grid-template-rows: auto 1fr;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  }

  /* So the details start right under the meetings, however many bodies. */
  .place-page__bodies {
    grid-row: 1 / span 2;
    grid-column: 2;
  }

  .place-page__about {
    grid-column: 1;
  }
}
</style>
