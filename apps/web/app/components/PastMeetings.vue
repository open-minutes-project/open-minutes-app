<script setup lang="ts">
import type { ListedMeeting } from "./MeetingRows.vue";

/**
 * A body's past meetings, one month at a time. The year and month links are
 * addresses, so they work without JavaScript.
 */
const props = defineProps<{
  meetings: ListedMeeting[];
  years: { year: number; count: number }[];
  /** The shown year's months, latest first. */
  months: { year: number; month: number; count: number }[];
  shown: { year: number; month: number } | null;
}>();

const locale = useLocale();
const monthName = computed(() => {
  if (!props.shown) return "";
  const { year, month } = props.shown;
  return formatDate(`${year}-${String(month).padStart(2, "0")}`, locale);
});

const pickers = computed(() =>
  [
    {
      label: "Past meetings by year",
      links: props.years.map(({ year, count }) => ({
        key: year,
        text: String(year),
        count,
        query: { year },
        current: year === props.shown?.year,
      })),
    },
    {
      label: `Past meetings in ${props.shown?.year} by month`,
      links: props.months.map(({ year, month, count }) => ({
        key: month,
        text: formatMonthShort(month, locale),
        count,
        query: { year, month },
        current: month === props.shown?.month,
      })),
    },
  ].filter((p) => p.links.length > 1),
);
</script>

<template>
  <section aria-labelledby="past-meetings">
    <h2 id="past-meetings">Past meetings</h2>
    <slot />
    <p v-if="!shown">No past meetings have been recorded yet.</p>
    <template v-else>
      <nav
        v-for="picker in pickers"
        :key="picker.label"
        class="past-meetings__picker"
        :aria-label="picker.label"
      >
        <ul>
          <li v-for="link in picker.links" :key="link.key">
            <NuxtLink
              :to="{ query: link.query, hash: '#past-meetings' }"
              :aria-current="link.current ? 'page' : undefined"
              >{{ link.text }}
              <span class="past-meetings__count"
                >{{ link.count
                }}<span class="visually-hidden">{{
                  link.count === 1 ? " meeting" : " meetings"
                }}</span></span
              ></NuxtLink
            >
          </li>
        </ul>
      </nav>
      <h3 id="past-meetings-month">{{ monthName }}</h3>
      <p class="past-meetings__note">Held unless marked.</p>
      <MeetingRows
        :meetings="meetings"
        aria-labelledby="past-meetings-month"
        data-testid="past-meetings"
      />
    </template>
  </section>
</template>

<style scoped>
/* Big targets that wrap on phones. */
.past-meetings__picker ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem;
  max-width: none;
  margin: 0 0 var(--space-1);
  padding: 0;
  list-style: none;
}

.past-meetings__picker a,
.past-meetings__picker a:visited {
  display: inline-flex;
  gap: 0.375rem;
  align-items: baseline;
  padding: 0.3125rem 0.625rem;
  border-radius: var(--radius);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  text-decoration: none;
}

.past-meetings__picker a:hover {
  background: var(--color-paper-muted);
  color: var(--color-ink);
}

/* The one shown, marked like the current link in the header. */
.past-meetings__picker a[aria-current="page"] {
  background: var(--color-highlight-tint);
  color: var(--color-on-highlight-tint);
  font-weight: var(--weight-strong);
}

.past-meetings__count {
  font-size: var(--text-xs);
  font-weight: 400;
}

h3 {
  margin: var(--space-2) 0 0;
}

.past-meetings__note {
  margin-bottom: var(--space-1);
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}
</style>
