<script setup lang="ts">
/**
 * Turns browser notifications about someone's favorites on or off for the
 * device they're using.
 */
const { state, ready, turnOn } = await useNotifications();

const heading = useTemplateRef<HTMLElement>("heading");
const busy = ref(false);
const message = ref("");
const failure = ref("");

/**
 * Runs what a button does, saying so when it doesn't work.
 * @param work What to do.
 * @param failed What to say then, by the answer's status.
 * @returns Nothing.
 */
async function act(
  work: () => Promise<void>,
  failed: (status: number | undefined) => string,
): Promise<void> {
  busy.value = true;
  message.value = "";
  failure.value = "";
  try {
    await work();
  } catch (error) {
    failure.value = failed((error as { statusCode?: number }).statusCode);
  } finally {
    busy.value = false;
  }
}

/**
 * Turns notifications on, which asks for permission.
 * @returns Nothing.
 */
async function on(): Promise<void> {
  await act(turnOn, (status) =>
    status === 409
      ? "Your account has 20 devices, the most it can. Remove one on your account page first."
      : "Notifications couldn't be turned on. Try again in a few minutes.",
  );
  // The button is gone, so go on from what replaced it.
  if (state.value !== "off") heading.value?.focus();
}

/**
 * Sends a test to this device.
 * @returns Nothing.
 */
async function test(): Promise<void> {
  await act(
    async () => {
      await $fetch("/api/notifications/test", { method: "POST" });
      message.value = "Test sent. It should arrive within a minute.";
    },
    (status) =>
      status === 429
        ? "That's enough tests for now. Wait an hour and try again."
        : "The test couldn't be sent. Try again in a few minutes.",
  );
}
</script>

<template>
  <section aria-labelledby="notifications">
    <h2 id="notifications" ref="heading" tabindex="-1">
      Notifications on this device
    </h2>
    <template v-if="state === 'on'">
      <p>
        Notifications are on. You'll hear when your favorites list a meeting or
        post an agenda, agenda packet or minutes: between 8 a.m. and 9 p.m.
        where they meet, and at most five times a day.
      </p>
      <div class="notifications__actions">
        <button
          type="button"
          class="button button--secondary"
          :disabled="busy"
          @click="test"
        >
          Send a test
        </button>
        <form action="/notifications/off" method="post">
          <input type="hidden" name="device" value="this" />
          <button type="submit" class="button button--secondary">
            Turn off
          </button>
        </form>
      </div>
      <p role="status">{{ message }}</p>
    </template>
    <template v-else>
      <p>
        Get a notification when your favorites list a meeting or post an agenda,
        agenda packet or minutes.
      </p>
      <p v-if="!ready">Notifications aren't available right now.</p>
      <template v-else-if="state === 'needs-home-screen'">
        <p>
          On an iPhone or iPad, this works only from your Home Screen. To add
          the site:
        </p>
        <ol>
          <li>Open the Share menu and choose "Add to Home Screen".</li>
          <li>If you see "Open as Web App", leave it on. Choose "Add".</li>
          <li>
            Open the site from its new icon, sign in, and come back to this
            page.
          </li>
        </ol>
      </template>
      <p v-else-if="state === 'unsupported'">
        This browser doesn't support notifications, or has them off in a private
        window. Try another browser, or update this one.
      </p>
      <p v-else-if="state === 'blocked'">
        This browser blocks notifications from this site. Allow them in the
        browser's settings for this site, then load this page again.
      </p>
      <template v-else>
        <p>
          To reach you, we store an address for this device with your account.
          Your browser's maker, such as Apple, Google, Microsoft or Mozilla,
          delivers each message. It can see when one arrives, but not what it
          says. Turning notifications off deletes the address.
        </p>
        <button
          type="button"
          class="button"
          :disabled="busy || state === 'checking'"
          @click="on"
        >
          Turn on
        </button>
        <noscript><p>Turning them on needs JavaScript.</p></noscript>
      </template>
    </template>
    <p v-if="failure" role="alert">{{ failure }}</p>
  </section>
</template>

<style scoped>
.notifications__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.notifications__actions form {
  margin: 0;
}
</style>
