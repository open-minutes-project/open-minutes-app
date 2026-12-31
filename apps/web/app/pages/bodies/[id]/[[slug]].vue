<script setup lang="ts">
import { bodyDisplay } from "~/utils/body-display";

const locale = useLocale();
const route = useRoute();

// The body and its meetings load at once, not one after another.
// Past meetings come a month at a time (`?year=&month=`), so busy years stay
// short enough to scan, on phones too.
const [{ data: body, error: failed }, { data: meetings, error: noMeetings }] =
  await Promise.all([
    useFetch(() => `/api/bodies/${route.params.id}`),
    useFetch(() => `/api/bodies/${route.params.id}/meetings`, {
      query: computed(() => ({
        year: route.query.year,
        month: route.query.month,
      })),
      default: () => ({
        upcoming: [],
        latest: null,
        years: [],
        months: [],
        shown: null,
        past: [],
      }),
    }),
  ]);

// Without its meetings, the page would wrongly say that it has none.
if (!body.value || noMeetings.value) {
  throw createError(pageError(failed.value ?? noMeetings.value));
}

// IDs are permanent; the slug follows the current name. Send old or missing
// slugs to the canonical URL, keeping the month they ask for.
if (route.path !== body.value.path) {
  await navigateTo(
    { path: body.value.path, query: route.query },
    { redirectCode: 301, replace: true },
  );
}

const display = computed(() =>
  body.value ? bodyDisplay(body.value) : { name: "Body", caption: "" },
);
const displayName = computed(() => display.value.name);
/** The name where the page's caption isn't beside it. */
const fullName = computed(() => {
  const b = body.value;
  if (!b || b.isSoleBody) return displayName.value;
  return bodyWithPlace(b.name, b.jurisdiction.name);
});

useHead({
  title: () => fullName.value,
  link: () => [
    {
      rel: "alternate",
      type: "text/markdown",
      href: `/bodies/${body.value?.id}/record.md${meetings.value.shown ? "?year=" + meetings.value.shown.year + "&month=" + meetings.value.shown.month : ""}`,
    },
    {
      rel: "alternate",
      type: "application/rss+xml",
      title: `${fullName.value}: new meetings and records`,
      href: body.value?.feeds.news,
    },
  ],
});

const { siteUrl } = useRuntimeConfig().public;
const description = computed(() => {
  const b = body.value!;
  if (b.description) return b.description;
  const subject = b.isSoleBody
    ? `${b.name} for ${b.jurisdiction.name}`
    : `${b.name}, ${b.jurisdiction.name}`;
  return `Meetings of the ${subject}: agendas, minutes, recordings and transcripts.`;
});
useSeoMeta({ description, ogDescription: description });
useStructuredData(() => {
  const b = body.value!;
  return {
    "@type": "GovernmentOrganization",
    name: bodyWithPlace(b.name, b.jurisdiction.name),
    description: description.value,
    url: `${siteUrl}${b.path}`,
    sameAs: b.url ?? undefined,
    parentOrganization: b.parent
      ? {
          "@type": "GovernmentOrganization",
          name: b.parent.name,
          url: `${siteUrl}${b.parent.path}`,
        }
      : undefined,
    areaServed: {
      "@type": "AdministrativeArea",
      name: b.jurisdiction.name,
      url: `${siteUrl}${b.jurisdiction.path}`,
    },
  };
});

const details = computed(() => {
  const b = body.value!;
  return [
    {
      label: "Place",
      value: b.jurisdiction.name,
      to: b.jurisdiction.path,
    },
    { label: "Part of", value: b.parent?.name, to: b.parent?.path },
    { label: "Type", value: bodyKindLabels[b.classification] },
    {
      label: "Founded",
      value: b.foundingDate ? formatDate(b.foundingDate, locale) : null,
    },
    {
      label: "Dissolved",
      value: b.dissolutionDate ? formatDate(b.dissolutionDate, locale) : null,
    },
    {
      label: "Website",
      value: b.url ? "Official website" : null,
      href: b.url ?? undefined,
    },
    {
      label: "Last checked against the official website",
      value: b.lastVerifiedAt
        ? formatTimestamp(b.lastVerifiedAt, b.timeZone, locale)
        : "Not yet",
    },
  ];
});

const relationText: Record<string, Record<string, string>> = {
  succeeded_by: { to: "Succeeded by", from: "Succeeded" },
  merged_into: { to: "Merged into", from: "Absorbed" },
};

/**
 * Describes when a name was in use.
 * @param name An other-name entry.
 * @param name.startDate When it started, if known.
 * @param name.endDate When it stopped, if known.
 * @returns Such as "until June 2020", or an empty string.
 */
function nameSpan(name: {
  startDate: string | null;
  endDate: string | null;
}): string {
  const { startDate, endDate } = name;
  if (startDate && endDate) {
    return `${formatDate(startDate, locale)} to ${formatDate(endDate, locale)}`;
  }
  if (endDate) return `until ${formatDate(endDate, locale)}`;
  if (startDate) return `from ${formatDate(startDate, locale)}`;
  return "";
}
</script>

<template>
  <template v-if="body">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Bodies', to: '/find?show=bodies' },
        { label: displayName },
      ]"
    />
    <div class="body-page">
      <div class="body-page__now">
        <div class="body-page__title">
          <PageHeading :title="displayName" :caption="display.caption">
            <p v-if="body.description">{{ body.description }}</p>
          </PageHeading>
          <div class="body-page__actions">
            <FavoriteButton :body-id="body.id" :path="body.path" />
            <!-- On wide screens the Follow section is already beside the title. -->
            <a href="#follow" class="button button--secondary body-page__follow"
              >Follow</a
            >
          </div>
        </div>
        <ChangedNotice />
        <BodyNextMeeting
          :upcoming="meetings.upcoming"
          :latest="meetings.latest"
        />
      </div>

      <FollowBody
        class="body-page__side"
        :body-id="body.id"
        :name="displayName"
        :feeds="body.feeds"
      />

      <PastMeetings
        class="body-page__past"
        :meetings="meetings.past"
        :years="meetings.years"
        :months="meetings.months"
        :shown="meetings.shown"
      >
        <p v-if="meetings.shown">
          <NuxtLink :to="`/bodies/${body.id}/coverage`"
            >See which meetings are missing records</NuxtLink
          >
        </p>
      </PastMeetings>

      <div class="body-page__about">
        <h2>About</h2>
        <DetailList :items="details" />

        <template v-if="body.membersFrom">
          <h3>Who meets as it</h3>
          <p>
            The members of the
            <NuxtLink :to="body.membersFrom.path">{{
              body.membersFrom.name
            }}</NuxtLink>
            also meet as this body.
          </p>
        </template>

        <template v-if="body.subcommittees.length">
          <h3>Subcommittees</h3>
          <ul>
            <li v-for="sub in body.subcommittees" :key="sub.id">
              <NuxtLink :to="sub.path">{{ sub.name }}</NuxtLink>
            </li>
          </ul>
        </template>

        <template v-if="body.otherNames.length || body.relations.length">
          <h3>History</h3>
          <ul>
            <li v-for="name in body.otherNames" :key="name.name">
              Also known as {{ name.name }}
              <template v-if="nameSpan(name)">({{ nameSpan(name) }})</template>
            </li>
            <li v-for="rel in body.relations" :key="rel.kind + rel.body.id">
              {{ relationText[rel.kind]?.[rel.direction] }}
              <NuxtLink :to="rel.body.path">{{ rel.body.name }}</NuxtLink>
              <template v-if="rel.date">
                on {{ formatDate(rel.date, locale) }}</template
              >
            </li>
          </ul>
        </template>
      </div>
    </div>

    <PressCoverage :about="body.id" />
    <AdminControls :about="body.id" kind="body" />
    <ContributeLinks :about="body.id" kind="body" />
  </template>
</template>

<style scoped>
.body-page {
  display: grid;
  gap: var(--space-4) var(--space-5);
  margin-bottom: var(--space-4);
}

.body-page > * {
  min-width: 0;
}

.body-page__title {
  display: flex;
  flex-wrap: wrap;
  column-gap: var(--space-3);
  justify-content: space-between;
}

.body-page__title .page-heading {
  flex: 1 1 20rem;
  min-width: 0;
}

.body-page__actions {
  display: flex;
  gap: var(--space-1);
  align-items: flex-start;
  margin-bottom: var(--space-3);
}

.body-page :deep(h2) {
  margin-top: 0;
}

/* Follow and the details sit beside the meetings, level with the title. */
@media (min-width: 60rem) {
  .body-page {
    grid-template-rows: auto auto 1fr;
    grid-template-columns: minmax(0, 1fr) 20rem;
  }

  .body-page__now {
    grid-row: 1 / span 2;
    grid-column: 1;
  }

  .body-page__past {
    grid-row: 3;
    grid-column: 1;
  }

  .body-page__side {
    grid-row: 1;
    grid-column: 2;
  }

  /* Starts right under Follow, however tall the meetings are. */
  .body-page__about {
    grid-row: 2 / span 2;
    grid-column: 2;
  }

  .body-page__follow {
    display: none;
  }
}
</style>
