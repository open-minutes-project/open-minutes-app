<script setup lang="ts">
/** Asks for an emailed sign-in link. A plain form post. */
defineProps<{
  next: string;
  error?: string | undefined;
  siteKey: string | null;
}>();
</script>

<template>
  <form class="card card--form" action="/sign-in/link" method="post">
    <input type="hidden" name="next" :value="next" />
    <FormField
      label="Email address"
      :hint="
        emailSignUpsOpen
          ? 'Use the address you get email updates at, if you have any. We never show or share it.'
          : 'We never show or share it.'
      "
      :error="error"
    >
      <template #default="field">
        <input
          :id="field.id"
          name="email"
          type="email"
          autocomplete="email"
          required
          :aria-invalid="field.invalid"
          :aria-describedby="field.describedby"
        />
      </template>
    </FormField>
    <TurnstileCheck v-if="siteKey" :site-key="siteKey" />
    <button type="submit" class="button">Email me a link</button>
  </form>
</template>
