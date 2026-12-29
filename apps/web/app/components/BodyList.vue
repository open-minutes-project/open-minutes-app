<script setup lang="ts">
import type { BodyClassification } from "@pma/db";

/** A place's bodies, each with its type and the body it's part of. */
defineProps<{
  bodies: {
    id: string;
    name: string;
    path: string;
    classification: BodyClassification;
    parentName: string | null;
    dissolutionDate: string | null;
  }[];
  label?: string;
}>();

const locale = useLocale();
</script>

<template>
  <RowList :rows="bodies" row-key="id" :label="label">
    <template #name="{ row }">
      <NuxtLink :to="row.path">{{ row.name }}</NuxtLink>
    </template>
    <template #facts="{ row }">
      {{ bodyKindLabels[row.classification]
      }}<template v-if="row.parentName">, part of {{ row.parentName }}</template
      ><template v-if="row.dissolutionDate"
        >, dissolved {{ formatDate(row.dissolutionDate, locale) }}</template
      >
    </template>
  </RowList>
</template>
