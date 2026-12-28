<script setup lang="ts">
const locale = useLocale();
const route = useRoute();
const { data: proposals } = await useFetch("/api/review");

useHead({
  title: "Review",
  meta: [{ name: "robots", content: "noindex" }],
});

const done: Record<string, string> = {
  approve: "Approved",
  reject: "Rejected",
  close: "Marked as handled",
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
      Suggestions from contributors and problem reports from readers, oldest
      first. Approving a tracking request leaves imports off until you enable a
      source.
    </p>
  </PageHeading>
  <StatusNotice
    v-if="typeof route.query.done === 'string' && done[route.query.done]"
    :title="done[route.query.done]!"
  />
  <p v-if="!proposals?.length">Nothing is waiting for review.</p>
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
    <p v-else class="text-muted">
      From {{ p.proposedBy.name || p.proposedBy.email }} ({{
        roleLabels[p.proposedBy.role] ?? p.proposedBy.role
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

    <p v-if="!p.requests.length && p.kind !== 'press'">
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
      <FormField
        label="Note"
        optional
        :hint="
          p.changes.censusId
            ? 'Needed to reject. Shown in the reader’s account.'
            : 'Needed to reject. Emailed to the contributor.'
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
            Approve
          </button>
          <button
            type="submit"
            name="decision"
            value="reject"
            class="button button--secondary"
          >
            Reject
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
  font-size: var(--text-lg);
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

.decide__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
