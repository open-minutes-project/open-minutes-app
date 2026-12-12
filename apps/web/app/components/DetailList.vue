<script setup lang="ts">
/** One fact about a record. Empty values are left out of the list. */
export interface Detail {
  label: string;
  value?: string | null;
  /** Internal link for the value. */
  to?: string;
  /** External link for the value. */
  href?: string;
}

const props = defineProps<{ items: Detail[] }>();

const shown = computed(() => props.items.filter((item) => item.value));
</script>

<template>
  <dl class="detail-list">
    <div v-for="item in shown" :key="item.label" class="detail-list__row">
      <dt>{{ item.label }}</dt>
      <dd>
        <NuxtLink v-if="item.to" :to="item.to">{{ item.value }}</NuxtLink>
        <ExternalDocumentLink
          v-else-if="item.href"
          :href="item.href"
          :label="item.value!"
        />
        <template v-else>{{ item.value }}</template>
      </dd>
    </div>
  </dl>
</template>

<style scoped>
.detail-list {
  margin-bottom: var(--space-4);
  border-top: 1px solid var(--color-rule);
}

.detail-list__row {
  display: grid;
  grid-template-columns: minmax(8rem, 14rem) 1fr;
  gap: var(--space-2);
  padding-block: var(--space-1);
  border-bottom: 1px solid var(--color-rule);
}

dt {
  font-weight: 700;
}

dd {
  margin: 0;
}

@media (max-width: 30rem) {
  .detail-list__row {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
