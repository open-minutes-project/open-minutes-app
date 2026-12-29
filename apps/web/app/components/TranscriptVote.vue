<script setup lang="ts">
import type { VoteLine } from "../utils/transcript-votes";

/**
 * The words of a motion and its vote, or of an attendance roll call, without
 * speakers: each name called sits
 * beside its answer. The heading and time are the transcript's.
 */
defineProps<{
  lines: VoteLine[];
  /** Whether it takes attendance rather than votes. */
  rollCall?: boolean;
  /** IDs of paragraphs that start inside the vote, for links to them. */
  anchors: string[];
  /** Splits text around the words being found, for highlighting. */
  mark: (text: string) => { text: string; match: boolean }[];
}>();
</script>

<template>
  <div class="transcript-vote" data-testid="transcript-vote">
    <span
      v-for="id in anchors"
      :id="id"
      :key="id"
      class="transcript-vote__anchor"
    />
    <p class="transcript-vote__note">
      Software often mixes up voices in quick
      {{ rollCall ? "replies" : "votes" }}, so speakers aren’t labeled here. The
      minutes are the official record.
    </p>
    <template v-for="(line, n) in lines" :key="n">
      <p v-if="'text' in line">
        <HighlightedText :segments="mark(line.text)" />
      </p>
      <dl v-else class="transcript-vote__calls">
        <div v-for="(call, c) in line.calls" :key="c">
          <dt><HighlightedText :segments="mark(call.name)" /></dt>
          <dd><HighlightedText :segments="mark(call.answer)" /></dd>
        </div>
      </dl>
    </template>
  </div>
</template>

<style scoped>
.transcript-vote {
  display: grid;
  gap: 0.375rem;
}

.transcript-vote p {
  margin: 0;
}

.transcript-vote .transcript-vote__note {
  margin-bottom: 0.25rem;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  line-height: 1.5;
}

/* Takes no room of its own, but links still scroll to it. */
.transcript-vote__anchor {
  position: absolute;
  scroll-margin-top: calc(4rem + var(--recording-height, 0rem));
}

/* One grid for all the names, so the answers line up. */
.transcript-vote__calls {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  column-gap: var(--space-2);
  margin: 0.25rem 0;
}

.transcript-vote__calls div {
  display: contents;
}

.transcript-vote__calls dt {
  font-weight: inherit;
}

.transcript-vote__calls dd {
  margin: 0;
}
</style>
