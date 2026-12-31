import type { Directive } from "vue";

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const entered = new WeakMap<HTMLFormElement, Map<Field, string>>();

/**
 * `v-keep-entered` on a form. Taking over the server's page (hydration) sets
 * every field back to what the server rendered. These hooks run just before
 * and just after that, so what the visitor entered while the scripts loaded
 * is put back. Not for checkboxes or radio buttons.
 */
export const vKeepEntered: Directive<HTMLFormElement> = {
  created(form) {
    const fields = form.querySelectorAll<Field>(
      "select, textarea, input:not([type=hidden], [type=checkbox], [type=radio])",
    );
    entered.set(form, new Map([...fields].map((f) => [f, f.value])));
  },
  beforeMount(form) {
    for (const [field, value] of entered.get(form) ?? []) {
      field.value = value;
      field.dispatchEvent(new Event("input"));
    }
    entered.delete(form);
  },
};
