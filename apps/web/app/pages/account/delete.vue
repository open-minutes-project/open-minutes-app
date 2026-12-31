<script setup lang="ts">
const route = useRoute();
const { data: account } = await useFetch("/api/account");

useHead({
  title: "Delete your account",
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <AppBreadcrumbs
    :items="[
      { label: 'Your account', to: '/account' },
      { label: 'Delete your account' },
    ]"
  />
  <PageHeading title="Delete your account">
    <p v-if="account?.role === 'admin'">
      Admin accounts can't be deleted here.
    </p>
    <p v-else>This happens at once, and we can't undo it.</p>
  </PageHeading>
  <p v-if="route.query.error" role="alert">
    <strong>That didn't work, and nothing was deleted.</strong> Try again.
  </p>
  <template v-if="account && account.role !== 'admin'">
    <h2>What goes</h2>
    <ul>
      <li>
        Your account's name<template v-if="account.email"
          >, your email address</template
        >, and any request to become a contributor.
      </li>
      <li>
        Your passkeys and recovery code. Every device you're signed in on is
        signed out.
      </li>
      <li>Your favorites, and the devices that get notifications.</li>
      <li>Your saved meetings and moments.</li>
      <li>Suggestions and reports still waiting for review.</li>
      <li>Your saved searches.</li>
      <li>
        What you wrote in suggestions and reports that were never published.
      </li>
    </ul>

    <h2>What stays</h2>
    <ul>
      <li>
        Corrections and additions that were published, with the notes you wrote
        for them. They're part of the public record, and pages never say who
        made them.
      </li>
      <li>
        A record that a suggestion or report was sent and what an admin decided,
        without who sent it. If an admin agreed to a tracking request, the
        public body you asked for stays too.
      </li>
      <li>
        Your account's random ID, so that restoring a backup can't bring the
        account back.
      </li>
      <li>Copies in our database backups, for up to 30 days.</li>
    </ul>

    <h2>Before you go</h2>
    <p>You can't download your data once the account is deleted.</p>
    <form action="/account/export" method="post">
      <button type="submit" class="button button--secondary">
        Download my data
      </button>
    </form>

    <form class="card card--form" action="/account/delete" method="post">
      <label v-if="account.alerts.length" class="stop-emails">
        <input type="checkbox" name="emails" value="stop" checked />
        <span>Also stop the email updates sent to {{ account.email }}</span>
      </label>
      <div class="actions">
        <button type="submit" class="button">Delete my account for good</button>
        <NuxtLink class="button button--secondary" to="/account"
          >Keep my account</NuxtLink
        >
      </div>
    </form>
  </template>
</template>

<style scoped>
.card {
  margin-top: var(--space-4);
}

.stop-emails {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
  margin-bottom: var(--space-3);
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
