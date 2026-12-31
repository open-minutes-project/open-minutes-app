<script setup lang="ts">
import type { LinkedVersion } from "~/utils/document-links";

/** A meeting's record, such as its minutes, newest version first. */
export interface MeetingRecord {
  id: string;
  type: string;
  origin: string | null;
  provenance?: import("@pma/db").RecordProvenance;
  versions: (LinkedVersion & {
    id: string;
    stage: string | null;
    retrievedAt: string;
    link: { checkedAt: string | null } | null;
  })[];
}

const props = defineProps<{
  /** Records with at least one version. */
  artifacts: MeetingRecord[];
  timeZone: string;
  /** What's expected but wasn't found. Said here only on phones. */
  missing: string | null;
  /** Whether to offer to report a wrong link. */
  reportable?: boolean;
}>();

const locale = useLocale();

const rows = computed(() =>
  props.artifacts.map((a) => {
    const current = a.versions[0]!;
    return {
      id: a.id,
      provenance: a.provenance,
      checked: Boolean(current.link?.checkedAt),
      record: artifactLabel(a.type, current.stage),
      links: documentLinks(a.type, current),
      origin: a.origin ? transcriptOriginLabels[a.origin] : null,
      retrieved: formatMeetingDate(
        current.link?.checkedAt ?? current.retrievedAt,
        props.timeZone,
        locale,
      ),
      versions: a.versions.length,
      earlier: a.versions.slice(1).map((v) => ({
        id: v.id,
        label: `${artifactLabel(a.type, v.stage)}, ${formatMeetingDate(v.retrievedAt, props.timeZone, locale)}`,
        links: documentLinks(a.type, v),
      })),
    };
  }),
);

/** The one site every record is on, named once above the list. */
const site = computed(() =>
  sharedSite(
    props.artifacts.flatMap((a) =>
      a.versions.map((v) => documentLinks(a.type, v).href),
    ),
  ),
);
</script>

<template>
  <p v-if="site" class="records__checked">Documents are on {{ site }}.</p>
  <ul class="record-list records" role="list" data-testid="records">
    <li v-for="row in rows" :key="row.id">
      <DocumentLinks
        :links="row.links"
        :label="row.record"
        :site-named="Boolean(site)"
      />
      <span v-if="row.origin" class="text-muted"> ({{ row.origin }})</span>
      <br />
      <span class="records__checked"
        >{{ row.checked ? "Link checked" : "Retrieved" }}
        {{ row.retrieved }}</span
      >
      <template v-if="reportable">
        <span class="records__checked"> · </span
        ><WrongLink :record="row.id" :label="row.record" />
      </template>
      <RecordSource
        v-if="row.provenance"
        :source="row.provenance"
        :time-zone="timeZone"
      />
      <details v-if="row.earlier.length" class="versions">
        <summary>
          {{ row.versions }} versions<span class="visually-hidden">
            of {{ row.record }}</span
          >
        </summary>
        <ul class="record-list" role="list">
          <li v-for="v in row.earlier" :key="v.id">
            <DocumentLinks
              :links="v.links"
              :label="v.label"
              :site-named="Boolean(site)"
            />
          </li>
        </ul>
      </details>
    </li>
  </ul>
  <p v-if="missing" class="records__missing">{{ missing }}</p>
</template>

<style scoped>
/* Leaves room between the toggle and the first link (target spacing). */
.records {
  margin-top: var(--space-1);
}

.records > li {
  margin-bottom: var(--space-3);
}

.records__checked {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

/* Wider screens say it beside the meeting's actions. */
.records__missing {
  display: none;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

@media (max-width: 36rem) {
  .records__missing {
    display: block;
  }
}

.versions {
  font-size: var(--text-sm);
}
</style>
