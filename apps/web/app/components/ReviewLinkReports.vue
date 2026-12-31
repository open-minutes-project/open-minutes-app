<script setup lang="ts">
/**
 * Reports of one record's wrong link, for the review page: the link now
 * beside the ones suggested, and what each person said (ADR 0028).
 */
export interface LinkReports {
  record: { type: string; title: string | null; stage: string | null } | null;
  currentUrl: string | null;
  check: {
    status: string;
    checkedAt: string | null;
    detail: string | null;
    waiting: boolean;
  } | null;
  addresses: { url: string; known: boolean }[];
  reports: {
    id: string;
    by: string | null;
    from: string;
    createdAt: string;
    problem: string;
    url: string | null;
    reportedUrl: string | null;
    note: string | null;
  }[];
}

const props = defineProps<{ link: LinkReports }>();
const locale = useLocale();

/** Links as they were when reported, if an import has changed them since. */
const earlier = computed(() => [
  ...new Set(
    props.link.reports.flatMap((r) =>
      r.reportedUrl && r.reportedUrl !== props.link.currentUrl
        ? [r.reportedUrl]
        : [],
    ),
  ),
]);

/** What link checks last found, in words. */
const checked = computed(() => {
  const { check } = props.link;
  if (check?.waiting) return "Waiting to be checked again";
  if (!check?.checkedAt) return "Not checked yet";
  const words: Record<string, string> = {
    ok: "It opened",
    moved: "It opened, at another address",
    broken: "It didn't open",
  };
  const when = formatDate(check.checkedAt.slice(0, 10), locale);
  return `${words[check.status] ?? "No clear answer"} on ${when}${check.detail ? ` (${check.detail})` : ""}`;
});

const isRecording = computed(() =>
  ["video", "audio"].includes(props.link.record?.type ?? ""),
);
const label = computed(() => {
  const { record } = props.link;
  return record ? artifactLabel(record.type, record.stage) : "";
});
</script>

<template>
  <p v-if="!props.link.record">This record is gone.</p>
  <dl v-else class="reports">
    <dt>Record</dt>
    <dd>
      {{ label
      }}<template
        v-if="props.link.record.title && props.link.record.title !== label"
        >: {{ props.link.record.title }}</template
      >
    </dd>
    <dt>Link now</dt>
    <dd>
      <a :href="props.link.currentUrl!" rel="external noopener">{{
        props.link.currentUrl
      }}</a>
      <AppTag v-if="earlier.length" tone="red">Changed since</AppTag>
    </dd>
    <template v-for="url in earlier" :key="url">
      <dt>When reported</dt>
      <dd>
        <a :href="url" rel="external noopener">{{ url }}</a>
      </dd>
    </template>
    <dt>Last check</dt>
    <dd>{{ checked }}</dd>
    <template v-for="a in props.link.addresses" :key="a.url">
      <dt>Suggested</dt>
      <dd>
        <a :href="a.url" rel="external noopener noreferrer nofollow">{{
          a.url
        }}</a>
        <template v-if="!a.known">
          {{ " " }}<AppTag tone="red">Unfamiliar site</AppTag>
        </template>
      </dd>
    </template>
  </dl>
  <p v-if="props.link.addresses.some((a) => !a.known)">
    An unfamiliar site isn't a government's, a known meeting site or one we
    already link to. Check the address before you open it.
  </p>
  <p v-if="isRecording">
    Changing a recording's link leaves any transcript made from the old one on
    the page.
  </p>
  <ul class="reports__list">
    <li v-for="r in props.link.reports" :key="r.id">
      <strong>{{ linkProblemLabels[r.problem] ?? r.problem }}</strong>
      <span class="text-muted">
        · {{ r.by }} ({{ roleLabels[r.from] ?? r.from }}),
        {{ formatDate(r.createdAt.slice(0, 10), locale) }}</span
      >
      <template v-if="r.note"><br />“{{ r.note }}”</template>
    </li>
  </ul>
</template>

<style scoped>
.reports {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-3);
}

.reports dt {
  font-weight: var(--weight-strong);
}

.reports dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.reports__list {
  padding-left: var(--space-3);
}
</style>
