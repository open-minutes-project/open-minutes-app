<script setup lang="ts">
import { vKeepEntered } from "~/utils/keep-entered";

const route = useRoute();
const { can } = useViewer();
const { data: sheet, error: failed } = await useFetch(
  `/api/speakers/${encodeURIComponent(String(route.query.transcript ?? ""))}`,
);
if (!sheet.value) {
  throw createError({
    statusCode: failed.value?.statusCode ?? 404,
    statusMessage: failed.value?.statusMessage ?? "Page not found",
    fatal: true,
  });
}

const isEdit = computed(() => can("edit"));
/** Readers may name a few at a time (ADR 0028). */
const limited = computed(() => !can("propose"));
const heading = computed(() =>
  isEdit.value ? "Name the speakers" : "Suggest speakers' names",
);
const messages = Object.fromEntries(
  sheet.value.speakers.flatMap((s) => [
    [`who-${s.speaker}`, "Choose someone from the list"],
    [`name-${s.speaker}`, "Enter their name"],
    [`role-${s.speaker}`, "Enter their title, such as County Administrator"],
  ]),
);
const { value, error } = useSuggestForm({
  ...messages,
  reason: "Say how you know, so the reviewer can check it",
});
const refused = computed(() => {
  if (error("many")) return "You can name up to 5 speakers at a time";
  return error("limit") ? "You've reached the limit for now" : null;
});
const failedCount = computed(
  () =>
    String(route.query.error ?? "")
      .split(",")
      .filter(Boolean).length,
);

/**
 * A person as an option or label.
 * @param person Their name and title.
 * @returns Such as "Paul Savas, Commissioner".
 */
function describe(person: { name: string; role: string | null }): string {
  return person.role ? `${person.name}, ${person.role}` : person.name;
}

/**
 * What a speaker is shown as now, for the choice that keeps it.
 * @param s The speaker.
 * @returns The option's words.
 */
function keepLabel(s: NonNullable<typeof sheet.value>["speakers"][number]) {
  if (s.current?.kind === "named") return `Keep ${describe(s.current)}`;
  if (s.current?.kind === "commenter") return "Keep as a public commenter";
  if (s.likely?.sure) return `Keep ${describe(s.likely)}`;
  if (s.likely) return `Keep as likely ${describe(s.likely)}`;
  return `Keep as Speaker ${s.speaker}`;
}

useHead({
  title: () => `${heading.value}: ${sheet.value?.meeting.label}`,
  meta: [{ name: "robots", content: "noindex" }],
});
</script>

<template>
  <template v-if="sheet">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: sheet.meeting.label, to: sheet.meeting.path },
        { label: heading },
      ]"
    />
    <PageHeading :title="heading" :caption="sheet.meeting.label">
      <p>
        Software gave each voice in this transcript a number. Say who you
        recognize and leave the rest. Name only elected or appointed officials
        and staff, never members of the public, even if they say their names.
        <template v-if="!isEdit">An admin checks every suggestion.</template>
        <template v-if="limited">
          You can name up to 5 speakers at a time.</template
        >
      </p>
    </PageHeading>
    <StatusNotice v-if="refused" :title="refused">
      <p v-if="error('many')">
        Nothing was sent yet. Leave some speakers as they are, then send the
        rest.
      </p>
      <p v-else>
        Your suggestion wasn't sent. You can send more tomorrow, or once an
        admin has checked the ones that are waiting.
      </p>
    </StatusNotice>
    <StatusNotice
      v-else-if="failedCount"
      title="Nothing was saved yet. Check the fields marked below"
    />
    <form v-keep-entered action="/proposals/speakers" method="post">
      <input type="hidden" name="transcript" :value="sheet.artifactId" />
      <input type="hidden" name="version" :value="sheet.versionId" />
      <fieldset
        v-for="s in sheet.speakers"
        :key="s.speaker"
        class="card speaker"
      >
        <legend>Speaker {{ s.speaker }}</legend>
        <p class="speaker__about">
          {{ s.words === 1 ? "1 word" : `${s.words} words` }}. Longest remarks:
        </p>
        <ul class="speaker__quotes" role="list">
          <li v-for="q in s.quotes" :key="q.start">
            <a v-if="q.href" :href="q.href" rel="external noopener"
              ><span class="visually-hidden">Play the recording from </span
              >{{ formatOffset(q.start) }}</a
            >
            <span v-else>{{ formatOffset(q.start) }}</span>
            <div>
              <p v-if="q.before" class="speaker__before">
                Just before: {{ q.before }}
              </p>
              <p>{{ q.text }}</p>
            </div>
          </li>
        </ul>
        <FormField
          :label="`Who is Speaker ${s.speaker}?`"
          :error="error(`who-${s.speaker}`)"
        >
          <template #default="f">
            <select
              :id="f.id"
              :name="`who-${s.speaker}`"
              :aria-invalid="f.invalid"
              :aria-describedby="f.describedby"
            >
              <option value="">{{ keepLabel(s) }}</option>
              <optgroup v-if="sheet.people.length" label="Officials and staff">
                <option
                  v-for="p in sheet.people"
                  :key="speakerOption(p)"
                  :value="speakerOption(p)"
                  :selected="value(`who-${s.speaker}`) === speakerOption(p)"
                >
                  {{ describe(p) }}
                </option>
              </optgroup>
              <option
                value="other"
                :selected="value(`who-${s.speaker}`) === 'other'"
              >
                Another official or staff member
              </option>
              <option
                value="commenter"
                :selected="value(`who-${s.speaker}`) === 'commenter'"
              >
                A public commenter (not named)
              </option>
              <option
                v-if="s.likely || s.current"
                value="none"
                :selected="value(`who-${s.speaker}`) === 'none'"
              >
                Not known: show only the number
              </option>
            </select>
          </template>
        </FormField>
        <div class="speaker__other">
          <FormField label="Name" :error="error(`name-${s.speaker}`)">
            <template #default="f">
              <input
                :id="f.id"
                :name="`name-${s.speaker}`"
                :value="value(`name-${s.speaker}`)"
                maxlength="100"
                autocomplete="off"
                :aria-invalid="f.invalid"
                :aria-describedby="f.describedby"
              />
            </template>
          </FormField>
          <FormField
            label="Title"
            hint="Such as County Administrator."
            :error="error(`role-${s.speaker}`)"
          >
            <template #default="f">
              <input
                :id="f.id"
                :name="`role-${s.speaker}`"
                :value="value(`role-${s.speaker}`)"
                maxlength="100"
                autocomplete="off"
                :aria-invalid="f.invalid"
                :aria-describedby="f.describedby"
              />
            </template>
          </FormField>
        </div>
      </fieldset>
      <FormField
        label="How do you know?"
        :optional="isEdit"
        hint="Such as the roll call, or a name on the screen."
        :error="error('reason')"
      >
        <template #default="f">
          <textarea
            :id="f.id"
            name="reason"
            maxlength="2000"
            :required="!isEdit"
            :value="value('reason')"
            :aria-invalid="f.invalid"
            :aria-describedby="f.describedby"
          />
        </template>
      </FormField>
      <button type="submit" class="button">
        {{ isEdit ? "Save names" : "Send for review" }}
      </button>
    </form>
  </template>
</template>

<style scoped>
.speaker {
  min-width: 0;
  margin-inline: 0;
}

.speaker legend {
  float: left;
  width: 100%;
  padding: 0;
  font-size: var(--text-lg);
  font-weight: var(--weight-strong);
}

.speaker legend + * {
  clear: both;
}

.speaker p {
  margin: 0;
}

.speaker .speaker__about,
.speaker .speaker__before {
  color: var(--color-ink-muted);
  font-size: var(--text-sm);
}

.speaker__quotes {
  display: grid;
  gap: var(--space-2);
  max-width: 44rem;
  margin: var(--space-1) 0 var(--space-3);
  padding: 0;
  list-style: none;
}

.speaker__quotes li {
  display: grid;
  grid-template-columns: 3.5rem minmax(0, 1fr);
  column-gap: var(--space-2);
}

.speaker__quotes a,
.speaker__quotes span {
  font-size: var(--text-sm);
  font-variant-numeric: tabular-nums;
}

/* A long name would otherwise push the list past the card on a phone. */
.speaker select {
  width: 100%;
  min-width: 0;
}

/* Only for someone who isn't on the list; works without JavaScript. */
.speaker:not(:has(option[value="other"]:checked)) .speaker__other {
  display: none;
}
</style>
