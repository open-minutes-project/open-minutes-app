<script setup lang="ts">
defineProps<{
  /** Reads the page's query parameters, to show the filters in use. */
  param: (name: string) => string;
  /** Places with their bodies, to choose from. */
  jurisdictions: {
    id: string;
    name: string;
    bodies: { id: string; name: string }[];
  }[];
}>();

const documentTypes = Object.entries(artifactTypePlurals).filter(
  ([type]) => type !== "video" && type !== "audio",
);
</script>

<template>
  <!-- A plain GET form, so filters work without JavaScript. -->
  <form
    class="search-filters"
    action="/search"
    method="get"
    aria-label="Filter results"
  >
    <input type="hidden" name="q" :value="param('q')" />
    <input
      v-if="param('meeting')"
      type="hidden"
      name="meeting"
      :value="param('meeting')"
    />
    <input
      v-if="param('found') === 'week'"
      type="hidden"
      name="found"
      value="week"
    />
    <div class="field">
      <label for="search-jurisdiction">Place</label>
      <select id="search-jurisdiction" name="jurisdiction">
        <option value="">Anywhere</option>
        <option
          v-for="j in jurisdictions"
          :key="j.id"
          :value="j.id"
          :selected="param('jurisdiction') === j.id"
        >
          {{ j.name }}
        </option>
      </select>
    </div>
    <div class="field">
      <label for="search-body">Held by</label>
      <select id="search-body" name="body">
        <option value="">Anyone</option>
        <optgroup v-for="j in jurisdictions" :key="j.id" :label="j.name">
          <!-- The place comes first, so the closed list shows it. -->
          <option
            v-for="b in j.bodies"
            :key="b.id"
            :value="b.id"
            :selected="param('body') === b.id"
          >
            {{ j.name }}: {{ b.name }}
          </option>
        </optgroup>
      </select>
    </div>
    <div class="field">
      <label for="search-from">Meetings from</label>
      <input id="search-from" name="from" type="date" :value="param('from')" />
    </div>
    <div class="field">
      <label for="search-to">Meetings to</label>
      <input id="search-to" name="to" type="date" :value="param('to')" />
    </div>
    <div class="field">
      <label for="search-type">Show only</label>
      <select id="search-type" name="type">
        <option value="">All results</option>
        <option
          v-for="[type, label] in documentTypes"
          :key="type"
          :value="type"
          :selected="param('type') === type"
        >
          {{ label }}
        </option>
      </select>
    </div>
    <div class="field">
      <label for="search-transcript">Transcript</label>
      <select id="search-transcript" name="transcript">
        <option value="">Any meeting</option>
        <option value="yes" :selected="param('transcript') === 'yes'">
          Meetings with a transcript
        </option>
        <option value="no" :selected="param('transcript') === 'no'">
          Meetings without one yet
        </option>
      </select>
    </div>
    <div class="field">
      <label for="search-sort">Sort by</label>
      <select id="search-sort" name="sort">
        <option value="">Best match</option>
        <option value="newest" :selected="param('sort') === 'newest'">
          Newest meetings first
        </option>
      </select>
    </div>
    <button type="submit" class="button">Apply filters</button>
  </form>
</template>

<style scoped>
.search-filters {
  display: grid;
  gap: var(--space-2);
}

.field label {
  display: block;
  margin-bottom: 0.25rem;
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
  font-weight: var(--weight-label);
}

.field select,
.field input {
  width: 100%;
}
</style>
