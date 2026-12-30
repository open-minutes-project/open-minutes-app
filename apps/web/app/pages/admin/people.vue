<script setup lang="ts">
const locale = useLocale();
const { data: people, refresh } = await useFetch("/api/admin/people");
const message = ref("");
const reasons = reactive<Record<string, string>>({});

useHead({
  title: "People",
  meta: [{ name: "robots", content: "noindex" }],
});

/**
 * Changes someone's role or suspension, then reloads the list.
 * @param id The account.
 * @param body The change, as the people API takes it.
 * @param done What to announce when it worked.
 * @returns Nothing.
 */
async function change(
  id: string,
  body: Record<string, string>,
  done: string,
): Promise<void> {
  try {
    await $fetch(`/api/admin/people/${id}`, { method: "POST", body });
    message.value = done;
    await refresh();
  } catch (caught) {
    message.value =
      (caught as { statusMessage?: string }).statusMessage ??
      "That didn't work.";
  }
}
</script>

<template>
  <AppBreadcrumbs
    :items="[{ label: 'Admin', to: '/admin' }, { label: 'People' }]"
  />
  <PageHeading title="People">
    <p>
      Everyone with an account. Those without an email address have a random
      name. Readers who asked to contribute come first. Contributors'
      suggestions wait for review on the
      <NuxtLink to="/review">review page</NuxtLink>. Admins are added with
      <code>pnpm admin:create</code>.
    </p>
  </PageHeading>
  <p role="status" class="message">{{ message }}</p>
  <DataTable
    v-if="people"
    caption="People"
    :columns="[
      { key: 'account', label: 'Account' },
      { key: 'role', label: 'Role' },
      { key: 'joined', label: 'Joined' },
      { key: 'actions', label: 'Actions' },
    ]"
    :rows="
      people.map((p) => ({
        ...p,
        account: p.email ?? p.name,
        joined: formatDate(p.createdAt.slice(0, 10), locale),
        actions: '',
      }))
    "
    row-key="id"
    row-header="account"
  >
    <template #cell-role="{ row }">
      {{ roleLabels[row.role] ?? "Reader" }}
      <AppTag v-if="row.suspendedAt" tone="red">Suspended</AppTag>
      <p v-if="row.suspendedReason" class="text-muted">
        {{ row.suspendedReason }}
      </p>
      <p v-if="row.contributorRequest" class="request">
        <strong>Asked to contribute:</strong> {{ row.contributorRequest }}
      </p>
    </template>
    <template #cell-actions="{ row }">
      <div v-if="row.role !== 'admin'" class="actions">
        <button
          v-if="row.role !== 'contributor' && !row.suspendedAt"
          type="button"
          class="button"
          @click="
            change(
              row.id,
              { action: 'role', role: 'contributor' },
              `${row.account} is now a contributor.`,
            )
          "
        >
          Make contributor<span class="visually-hidden"
            >: {{ row.account }}</span
          >
        </button>
        <button
          v-else-if="row.role === 'contributor'"
          type="button"
          class="button button--secondary"
          @click="
            change(
              row.id,
              { action: 'role', role: 'reader' },
              `${row.account} is now a reader.`,
            )
          "
        >
          Make reader<span class="visually-hidden">: {{ row.account }}</span>
        </button>
        <button
          v-if="row.suspendedAt"
          type="button"
          class="button button--secondary"
          @click="
            change(
              row.id,
              { action: 'unsuspend' },
              `${row.account} can sign in again.`,
            )
          "
        >
          Lift suspension<span class="visually-hidden"
            >: {{ row.account }}</span
          >
        </button>
        <details v-else>
          <summary>
            Suspend<span class="visually-hidden">: {{ row.account }}</span>
          </summary>
          <label :for="`reason-${row.id}`">Why</label>
          <input :id="`reason-${row.id}`" v-model="reasons[row.id]" />
          <button
            type="button"
            class="button button--secondary"
            @click="
              change(
                row.id,
                { action: 'suspend', reason: reasons[row.id] ?? '' },
                `${row.account} is suspended and their pending suggestions are rejected.`,
              )
            "
          >
            Suspend and reject pending
          </button>
        </details>
      </div>
    </template>
  </DataTable>
</template>

<style scoped>
.actions {
  display: grid;
  gap: var(--space-1);
  justify-items: start;
}

.actions details {
  display: grid;
  gap: var(--space-1);
}

.request {
  max-width: 30rem;
  margin: var(--space-1) 0 0;
}

.message:empty {
  display: none;
}
</style>
