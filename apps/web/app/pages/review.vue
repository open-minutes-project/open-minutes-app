<script setup lang="ts">
const locale = useLocale();
const route = useRoute();

const senders = [
  { from: undefined, label: "Everyone" },
  { from: "reader", label: "Readers" },
  { from: "contributor", label: "Contributors" },
];
const { viewer } = useViewer();
const from = computed(() =>
  senders.some((s) => s.from === route.query.from)
    ? String(route.query.from)
    : undefined,
);
const { data: proposals } = await useFetch("/api/review", {
  query: { from },
});

useHead({
  title: "Review",
  meta: [{ name: "robots", content: "noindex" }],
});

const done: Record<string, string> = {
  approve: "Approved",
  reject: "Rejected",
  close: "Marked as handled",
  remove: "Rejected, and its wording removed",
  stop: "Suggestions from readers are stopped",
  resume: "Readers can send suggestions again",
};

/**
 * Shows a proposed or current value.
 * @param field The field.
 * @param value The value.
 * @param timeZone The meeting's time zone.
 * @returns Text for people.
 */
function show(field: string, value: unknown, timeZone: string | null): string {
  return showMeetingValue(field, value, timeZone, locale);
}
</script>

<template>
  <PageHeading title="Review">
    <p>
      Suggestions and problem reports from readers and contributors, oldest
      first. Nothing is published until you approve it. Approving a tracking
      request leaves imports off until you enable a source.
    </p>
  </PageHeading>
  <StatusNotice
    v-if="typeof route.query.done === 'string' && done[route.query.done]"
    :title="done[route.query.done]!"
  />
  <nav aria-label="Who sent it" class="senders">
    <span aria-hidden="true">From:</span>
    <NuxtLink
      v-for="s in senders"
      :key="s.label"
      :to="{ path: '/review', query: s.from ? { from: s.from } : {} }"
      :aria-current="from === s.from ? 'page' : undefined"
      >{{ s.label }}</NuxtLink
    >
  </nav>
  <form action="/review/readers" method="post" class="switch">
    <input
      type="hidden"
      name="open"
      :value="viewer.readerSuggestions ? '0' : '1'"
    />
    <p>
      {{
        viewer.readerSuggestions
          ? "Readers can name speakers and report wrong links."
          : "Readers can't send suggestions now. Contributors still can."
      }}
      <button type="submit" class="button button--secondary">
        {{
          viewer.readerSuggestions
            ? "Stop suggestions from readers"
            : "Let readers send suggestions"
        }}
      </button>
    </p>
  </form>
  <p v-if="!proposals?.length">
    Nothing {{ from ? `from ${from}s ` : "" }}is waiting for review.
  </p>
  <article
    v-for="p in proposals"
    :id="p.id"
    :key="p.id"
    class="card proposal"
    :aria-labelledby="`${p.id}-title`"
  >
    <h2 :id="`${p.id}-title`">
      {{ p.changes.censusId ? "Tracking request" : proposalKindLabels[p.kind] }}
      <template v-if="p.target">
        on <NuxtLink :to="p.target.path">{{ p.target.label }}</NuxtLink>
      </template>
    </h2>
    <template v-if="p.requests.length">
      <p>
        <strong
          >{{ directoryLabel(String(p.changes.name)) }},
          {{ p.changes.state }}</strong
        >
        · {{ p.requests.length }}
        {{ p.requests.length === 1 ? "requester" : "requesters" }}
      </p>
      <ul>
        <li v-for="r in p.requests" :key="r.id">
          <strong>{{ r.body }}</strong> ({{ r.requester }})
          <p>
            {{ r.note }}
            <a
              v-if="r.website"
              :href="r.website"
              rel="external noreferrer nofollow"
              >Meeting website</a
            >
          </p>
        </li>
      </ul>
      <p>
        This decision applies to the requests shown above.
        <NuxtLink
          v-if="p.existingPlace"
          :to="{ path: '/admin/sources', query: { place: p.existingPlace } }"
          >Review existing sources</NuxtLink
        >
        <NuxtLink
          v-else-if="p.canSetUp"
          :to="{
            path: '/admin/jurisdictions/new',
            query: { census: String(p.changes.censusId) },
          }"
          >Review place details</NuxtLink
        >
      </p>
    </template>
    <ReviewLinkReports v-else-if="p.link" :link="p.link" />
    <p v-else class="text-muted">
      From {{ p.proposedBy.name || p.proposedBy.email }} ({{
        roleLabels[p.from]
      }}), {{ formatDate(p.createdAt.slice(0, 10), locale) }}
    </p>

    <table v-if="p.kind === 'meeting'" class="changes">
      <caption class="visually-hidden">
        Proposed changes
      </caption>
      <thead>
        <tr>
          <th scope="col">Field</th>
          <th scope="col">Now</th>
          <th scope="col">Proposed</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(value, field) in p.changes" :key="field">
          <th scope="row">{{ meetingFieldLabels[field] ?? field }}</th>
          <td>
            {{
              show(field, p.target?.current[field], p.target?.timeZone ?? null)
            }}
            <AppTag
              v-if="
                p.target &&
                JSON.stringify(p.target.current[field]) !==
                  JSON.stringify(p.base[field])
              "
              tone="red"
              >Changed since</AppTag
            >
          </td>
          <td>
            <mark>{{ show(field, value, p.target?.timeZone ?? null) }}</mark>
          </td>
        </tr>
      </tbody>
    </table>

    <dl v-else-if="p.kind === 'press'" class="press">
      <dt>Headline</dt>
      <dd>{{ p.changes.headline }}</dd>
      <dt>Published by</dt>
      <dd>
        {{ p.changes.outlet }}
        <template v-if="p.changes.author">, {{ p.changes.author }}</template>,
        {{ p.changes.publishedOn }}
      </dd>
      <dt>Link</dt>
      <dd>
        <a :href="String(p.changes.url)" rel="external noopener nofollow">{{
          p.changes.url
        }}</a>
      </dd>
    </dl>

    <ProposalAddition
      v-else-if="
        !p.requests.length &&
        ['record', 'channel', 'place', 'speakers'].includes(p.kind)
      "
      :kind="p.kind"
      :changes="p.changes"
    />

    <p v-if="!p.requests.length && !p.link && p.kind !== 'press'">
      <strong>{{ p.kind === "report" ? "Report" : "Why" }}:</strong>
      {{ p.reason }}
    </p>
    <p v-if="!p.requests.length && p.evidenceUrl && p.kind !== 'press'">
      <strong>Evidence:</strong>
      <a :href="p.evidenceUrl" rel="external noopener nofollow">{{
        p.evidenceUrl
      }}</a>
    </p>

    <form :action="`/review/${p.id}`" method="post" class="decide">
      <input
        v-if="p.requests.length"
        type="hidden"
        name="requests"
        :value="
          p.requests
            .slice(1)
            .map((r) => r.id)
            .join(',')
        "
      />
      <template v-if="p.link">
        <input
          type="hidden"
          name="requests"
          :value="p.link.reports.map((r) => r.id).join(',')"
        />
        <ReviewLinkAddress
          v-if="p.link.record"
          :addresses="p.link.addresses"
          :error="
            route.query.error === 'address' && route.query.id === p.id
              ? 'Give the right address, starting with https://'
              : undefined
          "
        />
      </template>
      <FormField
        label="Note"
        optional
        :hint="
          p.changes.censusId
            ? 'Needed to reject. Shown in the reader’s account.'
            : 'Needed to reject. Whoever sent it sees it.'
        "
        :error="
          route.query.error === 'note' && route.query.id === p.id
            ? 'Say why it\'s rejected'
            : undefined
        "
      >
        <template #default="f">
          <textarea
            :id="f.id"
            name="note"
            maxlength="2000"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <div class="decide__buttons">
        <template v-if="p.kind === 'report'">
          <button type="submit" name="decision" value="close" class="button">
            Mark as handled
          </button>
        </template>
        <template v-else>
          <button type="submit" name="decision" value="approve" class="button">
            {{ p.link ? "Replace the link" : "Approve" }}
          </button>
          <button
            v-if="p.link"
            type="submit"
            name="decision"
            value="close"
            class="button button--secondary"
          >
            Mark as handled
          </button>
          <button
            type="submit"
            name="decision"
            value="reject"
            class="button button--secondary"
          >
            Reject
          </button>
          <!-- For a suggestion that names a member of the public (ADR 0021). -->
          <button
            v-if="p.link || p.kind === 'speakers'"
            type="submit"
            name="decision"
            value="remove"
            class="button button--secondary"
          >
            Reject and remove wording
          </button>
        </template>
      </div>
    </form>
  </article>
</template>

<style scoped>
.proposal {
  overflow-wrap: anywhere;
}

.proposal h2 {
  margin-top: 0;
}

.changes {
  width: 100%;
  max-width: 48rem;
  margin-bottom: var(--space-3);
  border-collapse: collapse;
}

.changes th,
.changes td {
  padding: var(--space-1) var(--space-2);
  border-bottom: 1px solid var(--color-border);
  text-align: left;
  vertical-align: top;
}

.press {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: var(--space-1) var(--space-3);
}

.press dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.senders {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1) var(--space-3);
  margin-bottom: var(--space-2);
}

.senders [aria-current] {
  color: inherit;
  font-weight: var(--weight-strong);
  text-decoration: none;
}

.switch p {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  align-items: center;
}

.decide__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
