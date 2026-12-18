<script setup lang="ts">
const { data: email } = await useFetch("/api/admin/email");

useHead({
  title: "Email",
  meta: [{ name: "robots", content: "noindex" }],
});

const locale = useLocale();

/**
 * Lists sends by kind.
 * @param sent Sends by kind.
 * @returns Such as "4 notices, 2 confirmations, 0 alerts".
 */
function byKind(sent: Record<string, number>): string {
  const labels: Record<string, string> = {
    notice: "notices",
    confirmation: "confirmations",
    alert: "alerts",
    "sign-in": "sign-in links",
    decision: "decisions",
  };
  return Object.entries(sent)
    .map(([kind, n]) => `${n.toLocaleString(locale)} ${labels[kind] ?? kind}`)
    .join(", ");
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'Email' }]"
  />
  <PageHeading title="Email">
    <p>
      Notices, confirmations, alerts and sign-in links, counted the way
      Cloudflare bills them: once per recipient. Addresses are never listed
      here.
    </p>
  </PageHeading>

  <template v-if="email">
    <h2>This month</h2>
    <DetailList
      data-testid="email-month"
      :items="[
        {
          label: 'Sent',
          value: `${email.month.total.toLocaleString(locale)} of ${email.included.toLocaleString(locale)} included`,
        },
        { label: 'By kind', value: byKind(email.month.sent) },
        { label: 'Failed', value: email.month.failed.toLocaleString(locale) },
      ]"
    />
    <p class="text-muted">
      Past the included emails, Cloudflare charges $0.35 per 1,000.
    </p>

    <h2>Today</h2>
    <DetailList
      data-testid="email-today"
      :items="[
        { label: 'Sent', value: email.today.total.toLocaleString(locale) },
        { label: 'By kind', value: byKind(email.today.sent) },
        { label: 'Failed', value: email.today.failed.toLocaleString(locale) },
      ]"
    />

    <h2>Subscriptions</h2>
    <DetailList
      data-testid="email-subscriptions"
      :items="[
        {
          label: 'Confirmed',
          value: email.subscriptions.confirmed.toLocaleString(locale),
        },
        {
          label: 'Awaiting confirmation',
          value: email.subscriptions.pending.toLocaleString(locale),
        },
      ]"
    />
  </template>
</template>
