<script setup lang="ts">
const [{ data: admin }, { data: email }] = await Promise.all([
  useFetch("/api/admin/me"),
  useFetch("/api/admin/email"),
]);

useHead({
  title: "Admin",
  meta: [{ name: "robots", content: "noindex" }],
});

/** Scheduled jobs an admin can run now. */
const jobs = [
  {
    id: "imports",
    label: "Import every source",
    about: "Fetches new and changed meetings from every enabled source.",
  },
  {
    id: "transcripts",
    label: "Look for transcripts",
    about:
      "Checks recordings for captions and starts or queues transcriptions with the chosen engine.",
  },
  {
    id: "links",
    label: "Check links and archive.org",
    about:
      "Checks record links, finds archive.org copies and asks it to save new records.",
  },
] as const;

const jobMessage = ref("");
const runningJob = ref<string | null>(null);

/**
 * Queues a job; the ingest Worker runs it within a minute or so.
 * @param job Which job.
 * @param label Its name, for the message.
 */
async function runJob(job: string, label: string): Promise<void> {
  runningJob.value = job;
  try {
    await $fetch(`/api/admin/jobs/${job}`, { method: "POST" });
    jobMessage.value = `${label}: queued. It runs within a minute or two.`;
  } catch {
    jobMessage.value = `${label}: couldn't be queued. Try again.`;
  } finally {
    runningJob.value = null;
  }
}

/** Ends the session and returns to the public site. */
async function signOut(): Promise<void> {
  // Better Auth requires a JSON body, even an empty one.
  await $fetch("/api/auth/sign-out", { method: "POST", body: {} });
  await navigateTo("/");
}
</script>

<template>
  <PageHeading title="Admin">
    <p data-testid="signed-in-as">Signed in as {{ admin?.email }}.</p>
  </PageHeading>
  <StatusNotice
    v-if="admin && !admin.twoFactorEnabled"
    title="Turn on a second factor"
  >
    <p>
      Your account signs in with a password alone.
      <NuxtLink to="/admin/security">Set up an authenticator app</NuxtLink>
      before adding another admin.
    </p>
  </StatusNotice>
  <p>
    <NuxtLink to="/admin/governments/new" class="button">
      Add a government
    </NuxtLink>
  </p>
  <ul>
    <li>
      <NuxtLink to="/admin/sources">Sources</NuxtLink>: each source's health,
      import runs and settings.
    </li>
    <li>
      <NuxtLink to="/admin/plugins">Plugins</NuxtLink>: the code that reads each
      meeting platform, and an editor to write and test new code.
    </li>
    <li>
      <NuxtLink to="/admin/people">People</NuxtLink>: who has signed in,
      requests to contribute, roles and suspensions.
    </li>
    <li>
      <NuxtLink to="/review">Review</NuxtLink>: contributors' suggestions and
      readers' problem reports.
    </li>
    <li>
      <NuxtLink to="/admin/press">Press coverage</NuxtLink>: news articles
      linked to meetings, agenda items, bodies and people.
    </li>
  </ul>

  <h2>Run scheduled jobs now</h2>
  <p>These run on their own schedule; run one now to see a change sooner.</p>
  <ul class="jobs">
    <li v-for="job in jobs" :key="job.id">
      <button
        type="button"
        class="button button--secondary"
        :disabled="runningJob !== null"
        @click="runJob(job.id, job.label)"
      >
        {{ job.label }}
      </button>
      <span class="text-muted">{{ job.about }}</span>
    </li>
  </ul>
  <p role="status" data-testid="job-status">{{ jobMessage }}</p>

  <p><NuxtLink to="/admin/links">Broken links</NuxtLink></p>
  <p><NuxtLink to="/admin/recordings">Recording channels</NuxtLink></p>
  <p><NuxtLink to="/admin/backfill">Recordings backfill</NuxtLink></p>
  <p><NuxtLink to="/admin/transcription">Transcription</NuxtLink></p>

  <template v-if="email">
    <h2>Email</h2>
    <DetailList
      data-testid="email"
      :items="[
        {
          label: 'Sent this month',
          value: `${email.month.total} of ${email.included} included (${email.month.sent.notice} notices, ${email.month.sent.confirmation} confirmations, ${email.month.sent.alert} alerts, ${email.month.sent['sign-in']} sign-in links, ${email.month.sent.decision} decisions)`,
        },
        { label: 'Failed this month', value: String(email.month.failed) },
        {
          label: 'Subscriptions',
          value: `${email.subscriptions.confirmed} confirmed, ${email.subscriptions.pending} awaiting confirmation`,
        },
      ]"
    />
    <p class="text-muted">
      Past the included emails, Cloudflare charges $0.35 per 1,000.
    </p>
  </template>

  <button type="button" class="button" @click="signOut">Sign out</button>
</template>

<style scoped>
.jobs {
  padding: 0;
  list-style: none;
}

.jobs > li {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-2);
  align-items: center;
  margin-bottom: var(--space-2);
}
</style>
