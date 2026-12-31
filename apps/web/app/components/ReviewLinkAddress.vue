<script setup lang="ts">
/** The right address for a wrong link: one that was suggested, or another. */
const props = defineProps<{
  /** The addresses people suggested. */
  addresses: { url: string }[];
  /** Set when the last try had no address to use. */
  error?: string | undefined;
}>();
const name = useId();
</script>

<template>
  <fieldset v-if="props.addresses.length > 1" class="addresses">
    <legend>Right address</legend>
    <div v-for="(a, index) in props.addresses" :key="a.url">
      <input
        :id="`${name}-${index}`"
        type="radio"
        name="address"
        :value="a.url"
      />
      <label :for="`${name}-${index}`">{{ a.url }}</label>
    </div>
  </fieldset>
  <input
    v-else-if="props.addresses.length === 1"
    type="hidden"
    name="address"
    :value="props.addresses[0]!.url"
  />
  <FormField
    :label="props.addresses.length ? 'Use another address' : 'Right address'"
    optional
    :hint="
      props.addresses.length
        ? 'Used instead of the suggested one.'
        : 'Needed to replace the link.'
    "
    :error="props.error"
  >
    <template #default="f">
      <input
        :id="f.id"
        name="otherAddress"
        type="url"
        maxlength="2000"
        autocomplete="off"
        :aria-invalid="f.invalid"
        :aria-describedby="f.describedby"
      />
    </template>
  </FormField>
</template>

<style scoped>
.addresses {
  min-width: 0;
  margin: 0 0 var(--space-3);
  padding: 0;
  border: 0;
}

.addresses legend {
  padding: 0;
  font-weight: var(--weight-strong);
}

.addresses div {
  display: flex;
  gap: var(--space-1);
  align-items: baseline;
  min-height: 1.75rem;
}

.addresses label {
  min-width: 0;
  font-weight: 400;
  overflow-wrap: anywhere;
}
</style>
