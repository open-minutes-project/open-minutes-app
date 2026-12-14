<script setup lang="ts">
import type { DocumentLinks } from "~/utils/document-links";

defineProps<{
  links: DocumentLinks;
  /** What the document is, such as "Agenda". */
  label: string;
  /** File format, such as "PDF". */
  format?: string;
}>();
</script>

<template>
  <span class="document-links">
    <ExternalDocumentLink
      v-if="links.external"
      :href="links.href"
      :label="label"
      :format="format"
    />
    <a v-else :href="links.href"
      >{{ label
      }}<span class="document-links__details"> (copy saved here)</span></a
    >
    <template v-if="links.problem">
      {{ " " }}<AppTag tone="red">{{ links.problem }}</AppTag>
    </template>
    <template v-if="links.copyHref">
      {{ " · " }}<SavedCopyLink :href="links.copyHref" :label="label" />
    </template>
    <template v-if="links.archiveHref">
      {{ " · "
      }}<a
        :href="links.archiveHref"
        class="document-links__more"
        rel="external noopener"
        >Internet Archive copy<span class="visually-hidden">
          of {{ label }}</span
        ></a
      >
    </template>
    <template v-if="links.originalHref">
      {{ " · "
      }}<a
        :href="links.originalHref"
        class="document-links__more"
        rel="external noopener"
        >Original link<span class="visually-hidden"> of {{ label }}</span></a
      >
    </template>
  </span>
</template>

<style scoped>
.document-links__details {
  font-weight: 400;
}

.document-links__more {
  font-size: var(--text-sm);
}
</style>
