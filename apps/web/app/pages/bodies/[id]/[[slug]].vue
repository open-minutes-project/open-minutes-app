<script setup lang="ts">
import { bodyDisplay } from "~/utils/body-display";

const locale = useLocale();
const route = useRoute();

// The body, its meetings and its members load at once, not one after another.
// Past meetings come a year at a time (`?year=`), so long histories stay
// short enough to scan, on phones too.
const [{ data: body }, { data: meetings }, { data: members }] =
  await Promise.all([
    useFetch(() => `/api/bodies/${route.params.id}`),
    useFetch(() => `/api/bodies/${route.params.id}/meetings`, {
      query: computed(() => ({ year: route.query.year })),
      default: () => ({ upcoming: [], years: [], year: null, past: [] }),
    }),
    useFetch(() => `/api/bodies/${route.params.id}/members`, {
      default: () => [],
    }),
  ]);

if (!body.value) {
  throw createError({
    statusCode: 404,
    statusMessage: "Page not found",
    fatal: true,
  });
}

// IDs are permanent; the slug follows the current name. Send old or missing
// slugs to the canonical URL.
if (route.path !== body.value.path) {
  await navigateTo(body.value.path, { redirectCode: 301, replace: true });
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

// Calendar apps subscribe to webcal: links instead of downloading once.
const requestUrl = useRequestURL();
const calendarSubscribeUrl = computed(
  () => `webcal://${requestUrl.host}${body.value?.feeds.calendar}`,
);

const memberColumns = [
  { key: "name", label: "Name" },
  { key: "role", label: "Role" },
  { key: "onBehalfOf", label: "Representing" },
];

const memberRows = computed(() =>
  members.value.map((m) => ({
    id: m.membershipId,
    name: m.person.name,
    path: m.person.path,
    role: m.role,
    onBehalfOf: m.onBehalfOf?.name ?? "",
  })),
);

const meetingColumns = [
  { key: "date", label: "Date", mono: true },
  { key: "title", label: "Meeting" },
  { key: "status", label: "Status" },
  { key: "transcript", label: "Transcript" },
  { key: "records", label: "Other records" },
];

/**
 * Shapes meetings as table rows.
 * @param list Meetings from the API.
 * @returns One row per meeting.
 */
function meetingRows(list: typeof meetings.value.upcoming) {
  const now = new Date();
  return list.map((m) => ({
    id: m.id,
    path: m.path,
    date: formatMeetingDate(m.startAt, m.timeZone, locale),
    title: m.displayTitle,
    status: m.status,
    closed: m.closed,
    past: new Date(m.startAt) < now,
    // The transcript is each meeting's main record, so it has its own column.
    transcript: m.transcript,
    records: m.artifactTypes
      .filter((t) => t !== "attachment" && t !== "transcript")
      .map((t) => artifactTypeLabels[t])
      .join(", "),
  }));
}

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
    <PageHeading :title="displayName" :caption="display.caption">
      <p v-if="body.description">{{ body.description }}</p>
    </PageHeading>

    <ChangedNotice />

    <DetailList :items="details" />

    <DataTable
      v-if="memberRows.length > 0"
      caption="Current members"
      :columns="memberColumns"
      :rows="memberRows"
      row-key="id"
      row-header="name"
    >
      <template #cell-name="{ row }">
        <NuxtLink :to="row.path">{{ row.name }}</NuxtLink>
      </template>
    </DataTable>

    <h2>Meetings</h2>
    <p>
      <NuxtLink :to="`/bodies/${body.id}/coverage`"
        >See which meetings are missing records</NuxtLink
      >
    </p>
    <template v-for="group in ['upcoming', 'past'] as const" :key="group">
      <nav
        v-if="group === 'past' && meetings.years.length > 1"
        class="years"
        aria-label="Past meetings by year"
      >
        <ul>
          <li v-for="y in meetings.years" :key="y.year">
            <NuxtLink
              :to="{ query: { year: y.year }, hash: '#past-meetings' }"
              :aria-current="y.year === meetings.year ? 'page' : undefined"
              >{{ y.year }}
              <span class="years__count"
                >({{ y.count
                }}<span class="visually-hidden"> meetings</span>)</span
              ></NuxtLink
            >
          </li>
        </ul>
      </nav>
      <DataTable
        v-if="meetings[group].length"
        :id="group === 'past' ? 'past-meetings' : undefined"
        :caption="
          group === 'upcoming'
            ? 'Upcoming meetings'
            : meetings.years.length > 1
              ? `Past meetings in ${meetings.year}`
              : 'Past meetings'
        "
        :columns="meetingColumns"
        :rows="meetingRows(meetings[group])"
        row-key="id"
        row-header="date"
      >
        <template #cell-date="{ row }">
          <NuxtLink :to="row.path">{{ row.date }}</NuxtLink>
        </template>
        <template #cell-status="{ row }">
          <MeetingStatusTag :status="row.status" :past="row.past" />
          <template v-if="row.closed">
            {{ " " }}<AppTag tone="red">Closed to the public</AppTag>
          </template>
        </template>
        <template #cell-transcript="{ row }">
          <TranscriptStatusTag :status="row.transcript" />
        </template>
        <template #cell-records="{ row }">
          {{ row.records || "None found yet" }}
        </template>
      </DataTable>
      <p v-else>
        {{
          group === "upcoming"
            ? "No upcoming meetings are known."
            : "No past meetings have been recorded yet."
        }}
      </p>
    </template>

    <h2>Follow {{ displayName }}</h2>
    <ul class="feeds">
      <li>
        <a :href="calendarSubscribeUrl">Subscribe to its meeting calendar</a>
        in your calendar app, or
        <a :href="body.feeds.calendar" download>download the calendar file</a>
        (iCalendar). Cancelled and rescheduled meetings update in place.
      </li>
      <li>
        <a :href="body.feeds.news">RSS feed</a> of new meetings and of agendas,
        agenda packets, minutes and recordings as they're found.
      </li>
    </ul>
    <h3 id="email-updates">Email updates</h3>
    <SubscribeForm :body-id="body.id" :body-name="displayName" />

    <template v-if="body.subcommittees.length">
      <h2>Subcommittees</h2>
      <ul>
        <li v-for="sub in body.subcommittees" :key="sub.id">
          <NuxtLink :to="sub.path">{{ sub.name }}</NuxtLink>
        </li>
      </ul>
    </template>

    <template v-if="body.otherNames.length || body.relations.length">
      <h2>History</h2>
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

    <h2>Why its meetings are public</h2>
    <template v-if="body.legalBasis.length">
      <p v-if="body.stateLaw">
        {{ body.stateLaw.state }}'s {{ body.stateLaw.name }} ({{
          body.stateLaw.citation
        }}) applies to it because:
      </p>
      <p v-else>Its meetings are public because:</p>
      <ul class="legal-basis">
        <li v-for="(basis, index) in body.legalBasis" :key="index">
          <strong>{{ subjectKindLabels[basis.subjectKind] }}</strong>
          <template v-if="basis.actsThrough">
            ({{ ""
            }}<NuxtLink :to="basis.actsThrough.path">{{
              basis.actsThrough.name
            }}</NuxtLink
            >)</template
          >
          <template v-if="basis.authority">
            under
            <a
              v-if="basis.authority.sourceUrl"
              :href="basis.authority.sourceUrl"
              rel="external noopener"
              >{{ basis.authority.citation }}</a
            >
            <template v-else>{{ basis.authority.citation }}</template>:
            {{ basis.authority.label }}.
          </template>
          <template v-if="basis.note"> {{ basis.note }}</template>
          <template v-if="basis.evidenceUrl">
            {{ " "
            }}<ExternalDocumentLink
              :href="basis.evidenceUrl"
              label="Where this comes from"
            />
          </template>
          <span v-if="basis.verifiedAt" class="text-muted">
            Checked {{ formatDate(basis.verifiedAt, locale) }}.</span
          >
        </li>
      </ul>
    </template>
    <p v-else>We haven't recorded which law applies to it yet.</p>

    <PressCoverage :about="body.id" />
    <AdminControls :about="body.id" kind="body" />
    <ContributeLinks :about="body.id" kind="body" />
  </template>
</template>

<style scoped>
/* Year links for past meetings: big targets that wrap on phones. */
.years ul {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  max-width: none;
  margin: 0 0 var(--space-2);
  padding: 0;
  list-style: none;
}

.years a,
.years a:visited {
  display: inline-flex;
  gap: 0.375rem;
  align-items: baseline;
  padding: 0.3125rem 0.625rem;
  border-radius: var(--radius);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  text-decoration: none;
}

.years a:hover {
  background: var(--color-paper-muted);
  color: var(--color-ink);
}

/* The year shown, marked like the current link in the header. */
.years a[aria-current="page"] {
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
  font-weight: var(--weight-strong);
}

.years__count {
  font-size: var(--text-xs);
  font-weight: 400;
}

.feeds li + li,
.legal-basis li + li {
  margin-top: var(--space-1);
}
</style>
