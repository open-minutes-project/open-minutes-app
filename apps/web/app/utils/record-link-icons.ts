import audioLinesIcon from "@iconify-icons/lucide/audio-lines";
import externalLinkIcon from "@iconify-icons/lucide/external-link";
import fileTextIcon from "@iconify-icons/lucide/file-text";
import paperclipIcon from "@iconify-icons/lucide/paperclip";
import videoIcon from "@iconify-icons/lucide/video";
import type { IconifyIcon } from "@iconify/vue/offline";

import type { RecordLinkKind } from "./labels";

/**
 * Lucide icon data for each record-link kind. Importing individual Iconify icon
 * modules keeps the bundle to the icons the site renders during SSR.
 */
export const recordLinkIcons: Record<RecordLinkKind, IconifyIcon> = {
  pdf: fileTextIcon,
  document: paperclipIcon,
  video: videoIcon,
  audio: audioLinesIcon,
  link: externalLinkIcon,
};
