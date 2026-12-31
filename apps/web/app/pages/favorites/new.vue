<script setup lang="ts">
const locale = useLocale();
const { data, error: failed } = await useFetch("/api/favorites/news");
if (!data.value) throw createError(pageError(failed.value));

useHead({
  title: "What's new",
  meta: [{ name: "robots", content: "noindex" }],
});

const isNew = useLastVisit(data.value.asOf);
const now = Date.parse(data.value.asOf);

type BodyNews = NonNullable<
  typeof data.value
>["days"][number]["bodies"][number];
type Item = BodyNews["entries"][number]["items"][number];

/**
 * Names something found.
 * @param item The meeting or record.
 * @returns Such as "Agenda", or "Computer transcript" for machine text.
 */
function itemLabel(item: Item): string {
  const { kind, origin } = item;
  if (kind === "meeting") return "Meeting listing";
  return (
    (origin && transcriptOriginLabels[origin]) ??
    artifactTypeLabels[kind] ??
    kind
  );
}

/**
 * One row for each meeting, and one for those left out.
 * @param news What was found for a body in a day.
 * @returns The rows.
 */
function toRows(news: BodyNews) {
  const { body, entries, more } = news;
  const rows = entries.map((entry) => ({
    key: entry.meeting.id,
    body,
    entry,
    // One mark says it all when everything is new.
    allNew: entry.items.every((item) => isNew(item.foundAt)),
    more: null,
  }));
  return more
    ? [...rows, { key: body.id, body, entry: null, allNew: false, more }]
    : rows;
}

const days = computed(() =>
  (data.value?.days ?? []).map((day) => ({
    date: day.date,
    heading: `Found ${formatDate(day.date, locale)}`,
    rows: day.bodies.flatMap((news) => toRows(news)),
  })),
);
</script>

<template>
  <template v-if="data">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Your account', to: '/account' },
        { label: 'Your favorites', to: '/favorites' },
        { label: 'What\'s new' },
      ]"
    />
    <PageHeading title="What's new">
      <p>
        Meetings and records we found in the last 30 days for your favorite
        public bodies. The dates say when we found them, so some may have been
        published earlier.
      </p>
    </PageHeading>

    <template v-if="!data.total">
      <p>
        You have no favorites yet. To add one, open the page of a council, board
        or commission and choose "Add to favorites" beside its name.
      </p>
      <p>
        <NuxtLink to="/find?show=bodies" class="button"
          >Find a public body</NuxtLink
        >
      </p>
    </template>
    <template v-else-if="!days.length">
      <p>We found nothing new for your favorites in the last 30 days.</p>
      <p v-if="data.next">
        Next meeting:
        <NuxtLink :to="data.next.path"
          >{{ data.next.body }}, {{ data.next.place }}</NuxtLink
        >,
        <time :datetime="machineStart(data.next)">{{
          formatMeetingTime(
            data.next.startAt,
            data.next.timeZone,
            locale,
            data.next.startTimeUnknown,
          )
        }}</time
        >.
      </p>
      <p v-else>None of your favorites has a meeting listed yet.</p>
    </template>

    <section v-for="day in days" :key="day.date" :aria-labelledby="day.date">
      <h2 :id="day.date">{{ day.heading }}</h2>
      <RowList :rows="day.rows" row-key="key" :label="day.heading">
        <template #name="{ row }">
          <template v-if="row.entry">
            <MeetingLink :meeting="row.entry.meeting" />
            {{ " "
            }}<MeetingStatusTag
              :status="row.entry.meeting.status"
              :past="Date.parse(row.entry.meeting.startAt) < now"
            />
            {{ " " }}<AppTag v-if="row.allNew" tone="green">New</AppTag>
          </template>
          <template v-else-if="row.more">
            <NuxtLink :to="row.body.path"
              >and {{ row.more.count }} more
              {{ row.more.count === 1 ? "meeting" : "meetings"
              }}<span class="visually-hidden">
                of {{ row.body.name }}, {{ row.body.place }}</span
              ></NuxtLink
            >
            {{ " "
            }}<AppTag v-if="isNew(row.more.foundAt)" tone="green">New</AppTag>
          </template>
        </template>
        <template #facts="{ row }">
          <p class="news-fact">{{ row.body.name }}, {{ row.body.place }}</p>
          <template v-if="row.entry">
            <p class="news-fact">
              <time :datetime="machineStart(row.entry.meeting)">{{
                formatMeetingTime(
                  row.entry.meeting.startAt,
                  row.entry.meeting.timeZone,
                  locale,
                  row.entry.meeting.startTimeUnknown,
                )
              }}</time>
            </p>
            <p class="news-fact news-fact--added">
              Added:
              <template v-for="(item, i) in row.entry.items" :key="i"
                >{{ i ? ", " : "" }}{{ itemLabel(item)
                }}<template v-if="!row.allNew && isNew(item.foundAt)">
                  {{ " " }}<AppTag tone="green">New</AppTag></template
                ></template
              >
            </p>
          </template>
        </template>
      </RowList>
    </section>
    <p v-if="data.cut">
      There's more from earlier days than fits here. Open a public body's page
      to see all its meetings.
    </p>
  </template>
</template>

<style scoped>
.news-fact {
  max-width: none;
  margin: 0;
}

.news-fact--added {
  color: var(--color-ink);
}
</style>
