<script setup lang="ts">
const locale = useLocale();
const route = useRoute();
const { data: account } = await useFetch("/api/account");

useHead({
  title: "Your account",
  meta: [{ name: "robots", content: "noindex" }],
});

const whyError = computed(() =>
  route.query.error === "why" ? "Tell us a little about why" : undefined,
);
</script>

<template>
  <template v-if="account">
    <PageHeading title="Your account">
      <p>
        Signed in as <strong>{{ account.email }}</strong> ({{
          roleLabels[account.role] ?? account.role
        }}).
      </p>
    </PageHeading>

    <StatusNotice v-if="route.query.requested" title="Request sent">
      <p>An admin will look at it and email you.</p>
    </StatusNotice>
    <StatusNotice v-if="route.query.saved" title="Saved" />
    <StatusNotice v-if="route.query.sent === 'place'" title="Suggestion sent">
      <p>An admin will look at it. It's listed below.</p>
    </StatusNotice>

    <h2 id="alerts">Your email updates</h2>
    <template v-if="account.alerts.length">
      <ul class="alerts">
        <li v-for="alert in account.alerts" :key="alert.token">
          <span>
            <NuxtLink :to="alert.bodyPath">{{ alert.body.name }}</NuxtLink>
            <span class="text-muted"> ({{ alert.jurisdiction.name }})</span>
          </span>
          <form action="/subscriptions/unsubscribe" method="post">
            <input type="hidden" name="token" :value="alert.token" />
            <button type="submit" class="button button--secondary">
              Stop<span class="visually-hidden">
                updates about {{ alert.body.name }}</span
              >
            </button>
          </form>
        </li>
      </ul>
    </template>
    <p v-else>
      You don't get any email updates yet. To start, choose "Get email updates"
      on the page of any public body.
    </p>

    <template v-if="account.abilities.includes('contributor:request')">
      <h2 id="contribute">Help keep records right</h2>
      <p>
        Contributors suggest corrections to meeting details and add news
        coverage. An admin checks each suggestion before it appears.
      </p>
      <StatusNotice
        v-if="account.contributorRequestedAt"
        title="You've asked to contribute"
      >
        <p>
          Sent
          {{ formatDate(account.contributorRequestedAt.slice(0, 10), locale) }}.
          An admin will email you.
        </p>
      </StatusNotice>
      <form v-else class="card" action="/account/request" method="post">
        <FormField
          label="Why would you like to contribute?"
          hint="For example, which places or public bodies you follow, and how you know them."
          :error="whyError"
        >
          <template #default="field">
            <textarea
              :id="field.id"
              name="why"
              maxlength="2000"
              required
              :aria-invalid="field.invalid"
              :aria-describedby="field.describedby"
            />
          </template>
        </FormField>
        <button type="submit" class="button">Ask to contribute</button>
      </form>
    </template>

    <template v-if="account.proposals.length || account.canPropose">
      <h2 id="suggestions">Your suggestions and reports</h2>
      <p v-if="!account.proposals.length">
        None yet. Look for "Improve this page" at the foot of meeting pages.
      </p>
      <DataTable
        v-else
        caption="Your suggestions and reports"
        :columns="[
          { key: 'what', label: 'What' },
          { key: 'sent', label: 'Sent' },
          { key: 'status', label: 'Status' },
        ]"
        :rows="
          account.proposals.map((p) => ({
            ...p,
            what: proposalKindLabels[p.kind],
            sent: formatDate(p.createdAt.slice(0, 10), locale),
          }))
        "
        row-key="id"
        row-header="what"
      >
        <template #cell-what="{ row }">
          {{ row.what }}
          <template v-if="row.target">
            on <NuxtLink :to="row.target.path">{{ row.target.label }}</NuxtLink>
          </template>
        </template>
        <template #cell-status="{ row }">
          {{ proposalStatusLabels[row.status] }}
          <template v-if="row.reviewNote">: {{ row.reviewNote }}</template>
          <form
            v-if="row.status === 'pending'"
            :action="`/proposals/${row.id}/withdraw`"
            method="post"
          >
            <button type="submit" class="link-button">Withdraw</button>
          </form>
        </template>
      </DataTable>
      <form
        v-if="account.canPropose"
        action="/account/notifications"
        method="post"
        class="notify"
      >
        <input
          type="hidden"
          name="notify"
          :value="account.notifyDecisions ? '0' : '1'"
        />
        <p>
          {{
            account.notifyDecisions
              ? "We email you when an admin decides on a suggestion."
              : "We don't email you about decisions."
          }}
          <button type="submit" class="link-button">
            {{ account.notifyDecisions ? "Stop these emails" : "Email me" }}
          </button>
        </p>
      </form>
    </template>

    <form action="/sign-out" method="post">
      <button type="submit" class="button button--secondary">Sign out</button>
    </form>
  </template>
</template>

<style scoped>
.alerts {
  max-width: 48rem;
  padding: 0;
  list-style: none;
}

.alerts li {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
  justify-content: space-between;
  padding: var(--space-2) 0;
  border-bottom: 1px solid var(--color-border);
}

.alerts form {
  margin: 0;
}

.link-button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--color-link, inherit);
  font: inherit;
  text-decoration: underline;
  cursor: pointer;
}

.notify {
  margin-top: var(--space-3);
}
</style>
