<script setup lang="ts">
import type { DocumentLinks } from "~/utils/document-links";

defineProps<{
  links: DocumentLinks;
  /** What the document is, such as "Agenda". */
  label: string;
  /** Hides the site when the list around it names it. */
  siteNamed?: boolean;
  /** What the document belongs to, only read out. */
  about?: string;
}>();
</script>

<template>
  <span class="document-links">
    <ExternalDocumentLink
      :href="links.href"
      :label="label"
      :format="links.format"
      :kind="links.kind"
      :site-named="siteNamed"
      :about="about"
    />
    <template v-if="links.problem">
      {{ " " }}<AppTag tone="red">{{ links.problem }}</AppTag>
    </template>
    <template v-if="links.archiveHref">
      {{ " · "
      }}<a :href="links.archiveHref" class="side-link" rel="external noopener"
        >Internet Archive copy<span class="visually-hidden">
          of {{ label }}{{ about ? ` for ${about}` : "" }}</span
        ></a
      >
    </template>
    <template v-if="links.originalHref">
      {{ " · "
      }}<a :href="links.originalHref" class="side-link" rel="external noopener"
        >Original link<span class="visually-hidden">
          of {{ label }}{{ about ? ` for ${about}` : "" }}</span
        ></a
      >
    </template>
  </span>
</template>
