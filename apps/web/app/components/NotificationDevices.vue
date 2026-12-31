<script setup lang="ts">
/** The devices that get notifications about someone's favorites. */
const locale = useLocale();
const { data } = await useFetch("/api/notifications", { key: "notifications" });
const devices = computed(() => data.value?.devices ?? []);
</script>

<template>
  <section aria-labelledby="notifications">
    <h2 id="notifications">Your notifications</h2>
    <template v-if="devices.length">
      <p>These devices get notifications about your favorites.</p>
      <ul class="devices">
        <li v-for="device in devices" :key="device.id">
          <span>
            Added {{ formatDate(device.addedOn, locale) }}
            <template v-if="device.current"> (this device)</template>
          </span>
          <form action="/notifications/off" method="post">
            <input
              type="hidden"
              name="device"
              :value="device.current ? 'this' : device.id"
            />
            <input type="hidden" name="from" value="account" />
            <button type="submit" class="button button--secondary">
              Remove<span class="visually-hidden">
                the device added {{ formatDate(device.addedOn, locale) }}</span
              >
            </button>
          </form>
        </li>
      </ul>
      <form action="/notifications/off" method="post">
        <input type="hidden" name="device" value="all" />
        <input type="hidden" name="from" value="account" />
        <button type="submit" class="button button--secondary">
          Turn off everywhere
        </button>
      </form>
    </template>
    <p v-else>
      No device gets notifications. You can
      <NuxtLink to="/favorites#notifications"
        >turn them on for your favorites</NuxtLink
      >.
    </p>
  </section>
</template>

<style scoped>
.devices {
  max-width: 48rem;
  padding: 0;
  list-style: none;
}

.devices li {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  justify-content: space-between;
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
}

.devices form {
  margin: 0;
}
</style>
