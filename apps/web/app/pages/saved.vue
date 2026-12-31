<script setup lang="ts">
const route = useRoute();
const locale = useLocale();
const { data, error: failed } = await useFetch("/api/saved", {
  query: { page: computed(() => route.query.page ?? "1") },
});
if (!data.value) throw createError(pageError(failed.value));

useHead({
  title: "Your saved items",
  meta: [{ name: "robots", content: "noindex" }],
});

/**
 * What a meeting's link leaves out.
 * @param meeting The meeting.
 * @returns Such as "Thursday, December 3, 2026 · City Council, Clackamas County".
 */
function aboutMeeting(meeting: {
  startAt: string;
  timeZone: string;
  body: string | null;
  place: string | null;
}): string {
  const body = [meeting.body, meeting.place].filter(Boolean).join(", ");
  const date = formatMeetingDate(meeting.startAt, meeting.timeZone, locale);
  return [date, body].filter(Boolean).join(" · ");
}
</script>

<template>
  <template v-if="data">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Your account', to: '/account' },
        { label: 'Your saved items' },
      ]"
    />
    <PageHeading title="Your saved items">
      <p>
        Meetings and moments you've saved, the latest meeting first. Other
        visitors can't see this list.
      </p>
    </PageHeading>

    <StatusNotice v-if="route.query.removed" title="Removed" />
    <StatusNotice
      v-if="route.query.error === 'full'"
      title="Your saved list is full"
    >
      <p>
        An account can save up to {{ data.max }} meetings and moments. Remove
        one to make room for another.
      </p>
    </StatusNotice>
    <StatusNotice
      v-if="route.query.error === 'limit'"
      title="Too many changes at once"
    >
      <p>That last change wasn't saved. Wait an hour and try again.</p>
    </StatusNotice>

    <template v-if="!data.total">
      <p>
        You haven't saved anything yet. Choose "Save meeting" on a meeting's
        page, or "Save this moment" on a paragraph of its transcript.
      </p>
      <p>
        <NuxtLink to="/search" class="button">Search meetings</NuxtLink>
      </p>
    </template>
    <p v-else-if="!data.groups.length">
      Nothing on this page.
      <NuxtLink to="/saved">Go to the first page</NuxtLink>
    </p>
    <RowList
      v-else
      :rows="data.groups"
      row-key="meetingId"
      label="Your saved items"
    >
      <template #name="{ row }">
        <div class="saved-row">
          <span v-if="row.meeting">
            <MeetingLink :meeting="row.meeting" />
            {{ " "
            }}<MeetingStatusTag
              :status="row.meeting.status"
              :past="Date.parse(row.meeting.startAt) < Date.now()"
            />
          </span>
          <span v-else>No longer available</span>
          <SavedRemove
            v-if="!row.meeting || row.whole"
            :meeting-id="row.meetingId"
            :page="data.page"
            :everything="!row.meeting"
            :about="row.meeting?.displayTitle ?? 'the meeting that\'s gone'"
          />
        </div>
      </template>
      <template #facts="{ row }">
        <template v-if="row.meeting">
          {{ aboutMeeting(row.meeting) }}
          <ol
            v-if="row.moments.length"
            class="saved-moments"
            role="list"
            :aria-label="`Moments in ${row.meeting.displayTitle}`"
          >
            <li
              v-for="moment in row.moments"
              :key="moment.key"
              class="saved-row"
            >
              <div>
                <p v-if="moment.now">
                  <!-- A full page load, so the page opens at the paragraph. -->
                  <a :href="moment.href!"
                    ><span class="visually-hidden">Moment at </span
                    >{{ formatOffset(moment.now.start) }}</a
                  >
                  <strong
                    v-if="moment.now.speaker"
                    class="saved-moments__speaker"
                    >{{ " "
                    }}<TranscriptSpeaker
                      :label="moment.now.speaker"
                      :person="moment.now.person ?? undefined"
                  /></strong>
                </p>
                <p v-if="moment.now" class="saved-moments__words">
                  {{ moment.now.words }}
                </p>
                <p v-else>
                  {{ formatOffset(moment.start) }}: the transcript has changed,
                  so this moment can't be found.
                  <a :href="moment.href!">Open the meeting</a>
                </p>
              </div>
              <SavedRemove
                :meeting-id="row.meetingId"
                :moment="moment"
                :page="data.page"
                :about="`the moment at ${formatOffset(moment.now?.start ?? moment.start)}`"
              />
            </li>
          </ol>
        </template>
        <template v-else>
          You saved this meeting or something said in it, but it isn't on the
          site any more.
        </template>
      </template>
    </RowList>

    <nav v-if="data.pages > 1" aria-label="Pages" class="saved-pages">
      <NuxtLink
        v-if="data.page > 1"
        :to="{ query: { page: data.page - 1 } }"
        rel="prev"
        >Previous page</NuxtLink
      >
      <span>Page {{ data.page }} of {{ data.pages }}</span>
      <NuxtLink
        v-if="data.page < data.pages"
        :to="{ query: { page: data.page + 1 } }"
        rel="next"
        >Next page</NuxtLink
      >
    </nav>
  </template>
</template>

<style scoped>
.saved-row {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  justify-content: space-between;
}

.saved-row > :first-child {
  min-width: 0;
}

.saved-moments {
  max-width: none;
  margin: var(--space-1) 0 0;
  padding: 0;
  list-style: none;
}

.saved-moments li {
  margin: 0;
  padding: var(--space-1) 0 var(--space-1) var(--space-2);
  border-left: 3px solid var(--color-border);
}

.saved-moments p {
  margin: 0;
}

.saved-moments a {
  font-variant-numeric: tabular-nums;
}

.saved-moments__speaker {
  color: var(--color-ink);
}

.saved-moments .saved-moments__words {
  max-width: 44rem;
  color: var(--color-ink);
  font-size: var(--text-base);
}

.saved-pages {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
</style>
