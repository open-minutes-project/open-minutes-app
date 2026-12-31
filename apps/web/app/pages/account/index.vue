<script setup lang="ts">
const locale = useLocale();
const route = useRoute();
const { data: account, refresh } = await useFetch("/api/account", {
  query: computed(() => ({ history: route.query.history ?? "1" })),
});

useHead({
  title: "Your account",
  meta: [{ name: "robots", content: "noindex" }],
});

/** How the person hears back, which takes an address to be by email. */
const requestAnswer = computed(() =>
  account.value?.email
    ? "We'll email you."
    : "If they agree, this page will say you're a contributor.",
);

const whyError = computed(() =>
  route.query.error === "why" ? "Tell us a little about why" : undefined,
);
</script>

<template>
  <template v-if="account">
    <PageHeading title="Your account">
      <p>
        Signed in as <strong>{{ account.email ?? account.name }}</strong> ({{
          roleLabels[account.role] ?? account.role
        }}).
      </p>
    </PageHeading>

    <StatusNotice v-if="route.query.requested" title="Request sent">
      <p>An admin will look at it. {{ requestAnswer }}</p>
    </StatusNotice>
    <StatusNotice v-if="route.query.saved" title="Saved" />
    <StatusNotice
      v-if="route.query.notifications === 'off'"
      title="Notifications turned off"
    />
    <StatusNotice v-if="route.query.sent === 'place'" title="Suggestion sent">
      <p>An admin will look at it. It's listed below.</p>
    </StatusNotice>

    <StatusNotice
      v-if="route.query.sent === 'tracking'"
      title="Tracking request received"
    >
      <p>
        You can follow its progress or withdraw it under
        <a href="#suggestions">your suggestions and reports</a>. Tracking starts
        only after an admin sets up a source.
      </p>
    </StatusNotice>
    <template v-if="emailSignUpsOpen || account.alerts.length">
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
        You don't get any email updates yet. To start, choose "Get email
        updates" on the page of any public body.
      </p>
    </template>

    <h2 id="favorites">Your favorites</h2>
    <p>
      <NuxtLink to="/favorites">See your favorite public bodies</NuxtLink> and
      their next meetings. Only you can see this list here.
    </p>

    <NotificationDevices />

    <h2 id="saved">Your saved items</h2>
    <p>
      <NuxtLink to="/saved">See your saved meetings and moments</NuxtLink>. Only
      you can see this list here.
    </p>

    <h2 id="searches">Your saved searches</h2>
    <p>
      <NuxtLink to="/searches">See your saved searches</NuxtLink> and what's new
      for each this week. Only you can see this list here.
    </p>

    <template v-if="account.abilities.includes('contributor:request')">
      <h2 id="contribute">Help keep records right</h2>
      <p>
        Contributors suggest corrections to meeting details and add news
        coverage. An admin checks each suggestion before it appears. You don't
        need to ask before you name speakers or report a wrong link.
      </p>
      <StatusNotice
        v-if="account.contributorRequestedAt"
        title="You've asked to contribute"
      >
        <p>
          Sent
          {{ formatDate(account.contributorRequestedAt.slice(0, 10), locale) }}.
          {{ requestAnswer }}
        </p>
      </StatusNotice>
      <form
        v-else
        class="card card--form"
        action="/account/request"
        method="post"
      >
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

    <template
      v-if="account.proposals.length || account.canPropose || account.page > 1"
    >
      <h2 id="suggestions">Your suggestions and reports</h2>
      <p v-if="!account.proposals.length">
        <template v-if="account.page > 1">No requests on this page.</template>
        <template v-else
          >None yet. Look for "Improve this page" at the foot of meeting
          pages.</template
        >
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
            what: p.request
              ? 'Tracking request for ' + p.request
              : proposalKindLabels[p.kind],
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
          {{ proposalStatusLabels[row.status]
          }}<template v-if="row.reviewNote">: {{ row.reviewNote }}</template>
          <form
            v-if="row.status === 'pending'"
            :action="`/proposals/${row.id}/withdraw`"
            method="post"
          >
            <button type="submit" class="link-button">Withdraw</button>
          </form>
        </template>
      </DataTable>
      <nav
        v-if="account.hasOlder || account.page > 1"
        aria-label="Suggestion history"
        class="history"
      >
        <NuxtLink
          v-if="account.page > 1"
          :to="{
            path: '/account',
            query: { history: account.page - 1 },
            hash: '#suggestions',
          }"
          >Newer requests</NuxtLink
        >
        <NuxtLink
          v-if="account.hasOlder"
          :to="{
            path: '/account',
            query: { history: account.page + 1 },
            hash: '#suggestions',
          }"
          >Older requests</NuxtLink
        >
      </nav>
      <p v-if="account.canPropose && !account.email">
        We decide on each suggestion, and the answer appears above.
      </p>
      <form
        v-else-if="account.canPropose"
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
              ? "We email you about suggestion decisions. Tracking requests update here only."
              : "We don't email you about decisions."
          }}
          <button type="submit" class="link-button">
            {{ account.notifyDecisions ? "Stop these emails" : "Email me" }}
          </button>
        </p>
      </form>
    </template>

    <template v-if="account.role === 'admin'">
      <p>
        Your password, second factor and passkeys are under
        <NuxtLink to="/admin/security">sign-in security</NuxtLink>.
      </p>
      <form action="/sign-out" method="post">
        <button type="submit" class="button button--secondary">Sign out</button>
      </form>
    </template>
    <AccountAccess
      v-else
      :email="account.email"
      :recovery-code="account.recoveryCode"
      :can-remove-email="account.canRemoveEmail"
      @changed="refresh()"
    />
    <AccountDataControls :is-admin="account.role === 'admin'" />
  </template>
</template>

<style scoped>
.history {
  display: flex;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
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
