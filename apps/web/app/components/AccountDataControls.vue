<script setup lang="ts">
/** Downloading and deleting the signed-in person's account (ADR 0027). */
defineProps<{
  /** Admin accounts can't be deleted from the site. */
  isAdmin: boolean;
}>();
</script>

<template>
  <section>
    <h2 id="your-data">Your data</h2>
    <p>
      Download everything we store about your account as one file (JSON). It
      leaves out anything that could be used to sign in.
    </p>
    <form action="/account/export" method="post">
      <button type="submit" class="button button--secondary">
        Download my data
      </button>
    </form>
    <p v-if="isAdmin" class="account-data__delete">
      Admin accounts can't be deleted here.
    </p>
    <template v-else>
      <p class="account-data__delete">
        You can delete your account at any time. Corrections you made that were
        published stay on their pages, which never say who made them.
      </p>
      <p>
        <NuxtLink class="button button--secondary" to="/account/delete"
          >Delete my account</NuxtLink
        >
      </p>
    </template>
  </section>
</template>

<style scoped>
.account-data__delete {
  margin-top: var(--space-3);
}
</style>
