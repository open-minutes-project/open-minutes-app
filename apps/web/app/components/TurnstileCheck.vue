<script setup lang="ts">
/**
 * Cloudflare Turnstile's bot check (ADR 0012). Inside a plain form it adds
 * its own hidden field; a page that posts with JavaScript reads the model.
 * Drawn by hand, so it also works after in-app navigation.
 */
interface Turnstile {
  render(
    element: HTMLElement,
    options: Record<string, unknown>,
  ): string | undefined;
  remove(widget: string): void;
  reset(widget: string): void;
}

const props = defineProps<{ siteKey: string }>();
/** The token, empty until the check passes. */
const token = defineModel<string>({ default: "" });

const box = useTemplateRef<HTMLElement>("box");
let widget: string | undefined;

const turnstile = () =>
  (globalThis as { turnstile?: Turnstile }).turnstile ?? null;

/** Draws the widget once both the script and the page are ready. */
function draw(): void {
  if (widget !== undefined || !box.value) return;
  widget = turnstile()?.render(box.value, {
    sitekey: props.siteKey,
    theme: "auto",
    callback: (value: string) => {
      token.value = value;
    },
    "expired-callback": () => {
      token.value = "";
    },
  });
}

/** Asks for a new token, since each works once. */
function reset(): void {
  token.value = "";
  if (widget !== undefined) turnstile()?.reset(widget);
}

defineExpose({ reset });

const src =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

onMounted(() => {
  if (turnstile()) {
    draw();
    return;
  }
  const script =
    document.querySelector<HTMLScriptElement>(`script[src="${src}"]`) ??
    document.createElement("script");
  script.addEventListener("load", draw);
  if (!script.src) {
    script.src = src;
    script.async = true;
    document.head.append(script);
  }
});

onBeforeUnmount(() => {
  if (widget !== undefined) turnstile()?.remove(widget);
});
</script>

<template>
  <div>
    <div ref="box" class="turnstile" />
    <noscript>
      <p>This needs JavaScript, for a quick check that you're not a bot.</p>
    </noscript>
  </div>
</template>

<style scoped>
/* The same room as below a form field. */
.turnstile {
  margin-bottom: var(--space-3);
}
</style>
