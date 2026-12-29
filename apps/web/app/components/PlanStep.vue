<script setup lang="ts">
/**
 * One change a connected app asks for: the record, and each field's old and
 * new value.
 */
import type { PlanPreview } from "@pma/db";

import type { PlanNote } from "~/utils/plan-display";

const props = defineProps<{
  step: PlanPreview;
  /** Notes this step doesn't share with the plan's others. */
  notes: PlanNote[];
  /** Says what the step does, when the plan's title doesn't. */
  showAction?: boolean;
}>();

const locale = useLocale();
const main = computed(() => props.step.targets[0]);
const others = computed(() => props.step.targets.slice(1));
const fields = computed(() => planFields(props.step, locale));
</script>

<template>
  <section class="plan-step">
    <p v-if="showAction" class="plan-step__action text-muted">
      {{ step.title }}
    </p>
    <h3 v-if="main">
      <NuxtLink v-if="main.path" :to="main.path">{{
        main.name ?? main.label
      }}</NuxtLink>
      <template v-else>{{ main.label }}</template>
    </h3>
    <p v-if="main?.meeting" class="plan-step__context">
      {{ targetContext(main, locale) }}
    </p>
    <!-- Its ID is all that tells an unnamed record, such as a run, apart. -->
    <p v-else-if="main?.version && !main.name">
      <code>{{ main.id }}</code>
    </p>
    <ul v-if="others.length" role="list" class="plan-step__others">
      <li v-for="target in others" :key="target.id">
        <NuxtLink v-if="target.path" :to="target.path">{{
          target.label
        }}</NuxtLink>
        <template v-else>{{ target.label }}</template>
        <template v-if="target.version && !target.name">
          <code>{{ target.id }}</code></template
        >
      </li>
    </ul>
    <dl v-if="fields.length" class="plan-step__fields">
      <div
        v-for="field in fields"
        :key="field.label"
        :class="{ 'plan-step__field--short': field.short }"
      >
        <dt>{{ field.label }}</dt>
        <dd v-if="field.before !== undefined">
          <span class="visually-hidden">Now: </span>
          <del>{{ field.before }}</del>
          <span v-if="field.short" aria-hidden="true"> →</span>
        </dd>
        <dd>
          <span v-if="field.before !== undefined" class="visually-hidden"
            >Becomes:
          </span>
          <ins>{{ field.after }}</ins>
        </dd>
      </div>
    </dl>
    <PlanNotes :notes="notes" />
  </section>
</template>

<style scoped>
.plan-step {
  padding-block: var(--space-2);
  border-top: 1px solid var(--color-border);
}

.plan-step h3,
.plan-step p,
.plan-step__others,
.plan-step__fields {
  margin-block: 0 0.25rem;
}

.plan-step__action,
.plan-step__context {
  font-size: var(--text-sm);
}

.plan-step__context {
  color: var(--color-ink-muted);
}

.plan-step__others {
  padding: 0;
  list-style: none;
}

.plan-step dt {
  color: var(--color-ink-muted);
}

.plan-step dd {
  margin: 0;
}

/* Short values share a line with their label. */
.plan-step__field--short {
  display: flex;
  flex-wrap: wrap;
  column-gap: 0.5rem;
}

.plan-step__field--short dt::after {
  content: ":";
}

del,
ins {
  white-space: pre-wrap;
}

del {
  color: var(--color-ink-muted);
}

ins {
  font-weight: var(--weight-strong);
  text-decoration: none;
}
</style>
