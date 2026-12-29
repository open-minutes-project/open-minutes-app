<script setup lang="ts">
/** Ways to hear about a body's new meetings and records. */
const props = defineProps<{
  bodyId: string;
  name: string;
  feeds: { calendar: string; news: string };
}>();

// Calendar apps subscribe to webcal: links instead of downloading once.
const requestUrl = useRequestURL();
const calendarSubscribeUrl = computed(
  () => `webcal://${requestUrl.host}${props.feeds.calendar}`,
);
</script>

<template>
  <section id="follow" class="follow" aria-labelledby="follow-title">
    <h2 id="follow-title">Follow {{ name }}</h2>
    <ul role="list">
      <li>
        <a :href="calendarSubscribeUrl">Subscribe to its meeting calendar</a>
        in your calendar app. Cancelled and rescheduled meetings update in
        place.
      </li>
      <li>
        <a :href="feeds.calendar" download>Download the calendar file</a>
        (iCalendar)
      </li>
      <li><a :href="feeds.news">RSS feed</a> of new meetings and records</li>
    </ul>
    <template v-if="emailSignUpsOpen">
      <h3 id="email-updates">Email updates</h3>
      <SubscribeForm :body-id="bodyId" :body-name="name" />
    </template>
  </section>
</template>

<style scoped>
.follow {
  padding: var(--space-3);
  border: var(--border-strong);
  border-radius: var(--radius-lg);
  background: var(--color-paper);
  scroll-margin-top: var(--space-2);
}

.follow h2 {
  margin: 0 0 var(--space-2);
  font-size: var(--text-lg);
}

.follow ul {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  font-size: var(--text-sm);
  list-style: none;
}

.follow h3 {
  margin-top: var(--space-3);
  font-size: var(--text-base);
}
</style>
