<script setup lang="ts">
import type { ListedMeeting } from "./MeetingRows.vue";

/** A body's next meeting and its latest one, the two people come for most. */
const props = defineProps<{
  /** Soonest first, with cancelled and rescheduled ones. */
  upcoming: ListedMeeting[];
  latest: ListedMeeting | null;
}>();

const locale = useLocale();
const now = Date.now();
const coming = computed(() => sortUpcoming(props.upcoming));

/**
 * A meeting's weekday and time.
 * @param m The meeting.
 * @returns Such as "Thursday, 10:00 AM PST".
 */
function when(m: ListedMeeting): string {
  return timeBesideDate(m.startAt, m.timeZone, locale, now, m.startTimeUnknown);
}
</script>

<template>
  <section class="next-meeting" aria-label="Next and latest meetings">
    <MeetingEntry
      v-if="coming.next"
      :start-at="coming.next.startAt"
      :time-zone="coming.next.timeZone"
      :highlight="coming.goingAhead"
      data-testid="next-meeting"
    >
      <p>Next meeting</p>
      <MeetingLink :meeting="coming.next" class="next-meeting__link" />
      {{ " " }}<MeetingStatusTag :status="coming.next.status" /><template
        v-if="coming.next.closed"
        >{{ " " }}<AppTag tone="red">Closed to the public</AppTag></template
      >
      <p>
        <time :datetime="machineStart(coming.next)">{{
          when(coming.next)
        }}</time
        ><template v-if="!coming.goingAhead"
          >. No later meeting is listed.</template
        >
      </p>
      <p v-if="recordsText(coming.next).length">
        {{ recordsText(coming.next).join(" · ") }}
      </p>
    </MeetingEntry>
    <p v-else class="next-meeting__none" data-testid="next-meeting">
      No upcoming meetings are known.
    </p>
    <div v-if="coming.calledOff.length" class="next-meeting__off">
      <h2>{{ coming.goingAhead ? "Not going ahead" : "Also called off" }}</h2>
      <MeetingRows :meetings="coming.calledOff" in-full />
    </div>

    <details v-if="coming.later.length" class="next-meeting__later">
      <summary>
        {{ coming.later.length }} later
        {{ coming.later.length === 1 ? "meeting" : "meetings" }}
      </summary>
      <MeetingRows :meetings="coming.later" in-full />
    </details>

    <MeetingEntry
      v-if="latest"
      :start-at="latest.startAt"
      :time-zone="latest.timeZone"
      :highlight="!coming.goingAhead"
      data-testid="latest-meeting"
    >
      <p>Latest meeting</p>
      <MeetingLink :meeting="latest" class="next-meeting__link" />
      {{ " " }}<MeetingStatusTag :status="latest.status" past /><template
        v-if="latest.closed"
        >{{ " " }}<AppTag tone="red">Closed to the public</AppTag></template
      >
      <p>
        <time :datetime="machineStart(latest)">{{ when(latest) }}</time>
      </p>
      <p>
        {{ recordsText(latest).join(" · ") || "No records found yet" }}
      </p>
    </MeetingEntry>
  </section>
</template>

<style scoped>
.next-meeting {
  display: grid;
  gap: var(--space-3);
  padding-block: var(--space-3);
  border-block: 1px solid var(--color-border);
}

.next-meeting__link {
  font-size: var(--text-lg);
  font-weight: var(--weight-strong);
  line-height: 1.35;
}

.next-meeting__none {
  margin: 0;
}

.next-meeting__off h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--text-base);
}

.next-meeting__later summary {
  width: fit-content;
  min-height: 1.5rem;
  font-weight: var(--weight-label);
  cursor: pointer;
}
</style>
