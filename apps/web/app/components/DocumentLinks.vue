<script setup lang="ts">
import type { DocumentLinks } from "~/utils/document-links";

defineProps<{
  links: DocumentLinks;
  /** What the document is, such as "Agenda". */
  label: string;
}>();
</script>

<template>
  <span class="document-links">
    <ExternalDocumentLink
      :href="links.href"
      :label="label"
      :format="links.format"
      :kind="links.kind"
    />
    <template v-if="links.problem">
      {{ " " }}<AppTag tone="red">{{ links.problem }}</AppTag>
    </template>
    <template v-if="links.archiveHref">
      {{ " · "
      }}<a :href="links.archiveHref" class="side-link" rel="external noopener"
        >Internet Archive copy<span class="visually-hidden">
          of {{ label }}</span
        ></a
      >
    </template>
    <template v-if="links.originalHref">
      {{ " · "
      }}<a :href="links.originalHref" class="side-link" rel="external noopener"
        >Original link<span class="visually-hidden"> of {{ label }}</span></a
      >
    </template>
  </span>
</template>
