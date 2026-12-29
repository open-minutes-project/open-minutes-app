<script setup lang="ts">
import type { RecordProvenance } from "@pma/db";

const props = defineProps<{ source: RecordProvenance; timeZone: string }>();
const locale = useLocale();
const date = (at: string | null) =>
  at ? formatMeetingDate(at, props.timeZone, locale) : "unknown";
</script>

<template>
  <details class="record-source text-muted">
    <summary>Source and version</summary>
    <p>
      {{ recordOriginLabel(source.origin) }}.
      <template v-if="source.origin === 'machine'"
        >Model {{ source.model ?? "unknown" }}.</template
      >
      <template v-if="source.type === 'minutes'"
        >Approval status {{ source.stage ?? "unknown" }}.</template
      >
      <a
        v-if="source.sourceUrl"
        :href="source.sourceUrl"
        rel="external noopener"
        >Original source</a
      >
      <template v-else>Source URL unknown</template>
    </p>
    <p>
      Version {{ source.versionId ?? "unknown" }}<br />
      Retrieved {{ date(source.retrievedAt) }}<br />
      Link checked {{ date(source.linkCheckedAt) }}<br />
      <template v-if="source.contentCheckedAt"
        >File checked {{ date(source.contentCheckedAt) }}</template
      >
    </p>
  </details>
</template>

<style scoped>
.record-source {
  margin-block: var(--space-1);
  font-size: var(--text-sm);
  overflow-wrap: anywhere;
}
.record-source summary {
  min-block-size: var(--space-3);
  cursor: pointer;
}
.record-source p {
  margin-block: var(--space-1);
}
</style>
