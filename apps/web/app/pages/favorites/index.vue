<script setup lang="ts">
import { bodyDisplay } from "~/utils/body-display";

const route = useRoute();
const { data, error: failed } = await useFetch("/api/favorites");
if (!data.value) throw createError(pageError(failed.value));

useHead({
  title: "Your favorites",
  meta: [{ name: "robots", content: "noindex" }],
});

const rows = computed(() =>
  (data.value?.favorites ?? []).map((body) =>
    Object.assign({ display: bodyDisplay(body) }, body),
  ),
);
</script>

<template>
  <template v-if="data">
    <AppBreadcrumbs
      :items="[
        { label: 'Home', to: '/' },
        { label: 'Your account', to: '/account' },
        { label: 'Your favorites' },
      ]"
    />
    <PageHeading title="Your favorites">
      <p>
        The public bodies you've added, those meeting soonest first. Other
        visitors can't see this list.
      </p>
      <p v-if="rows.length">
        <NuxtLink to="/favorites/new">See what's new</NuxtLink> from them in the
        last 30 days.
      </p>
    </PageHeading>

    <StatusNotice
      v-if="route.query.notifications === 'off'"
      title="Notifications are off on this device"
    />
    <StatusNotice v-if="route.query.removed" title="Removed from favorites" />
    <StatusNotice
      v-if="route.query.error === 'full'"
      title="Your favorites are full"
    >
      <p>
        An account can have up to {{ data.max }}. Remove one to make room for
        another.
      </p>
    </StatusNotice>
    <StatusNotice
      v-if="route.query.error === 'limit'"
      title="Too many changes at once"
    >
      <p>That last change wasn't saved. Wait an hour and try again.</p>
    </StatusNotice>

    <template v-if="!rows.length">
      <p>
        You have no favorites yet. To add one, open the page of a council, board
        or commission and choose "Add to favorites" beside its name.
      </p>
      <p>
        <NuxtLink to="/find?show=bodies" class="button"
          >Find a public body</NuxtLink
        >
      </p>
    </template>
    <RowList v-else :rows="rows" row-key="id" label="Your favorites">
      <template #name="{ row }">
        <div class="favorite__top">
          <span>
            <NuxtLink :to="row.path">{{ row.display.name }}</NuxtLink>
            {{ " " }}<AppTag v-if="row.dissolutionDate">Dissolved</AppTag>
          </span>
          <form action="/favorites/change" method="post">
            <input type="hidden" name="body" :value="row.id" />
            <input type="hidden" name="favorite" value="0" />
            <input type="hidden" name="from" value="list" />
            <button type="submit" class="button button--secondary">
              <span
                >Remove<span class="visually-hidden">
                  {{ row.name }}, {{ row.jurisdiction.name }}</span
                ></span
              >
            </button>
          </form>
        </div>
      </template>
      <template #facts="{ row }">
        {{ row.display.caption }}
        <FavoriteMeeting
          v-if="row.next"
          label="Next meeting"
          :meeting="row.next"
        />
        <p v-else class="favorite__none">No upcoming meetings are known.</p>
        <FavoriteMeeting
          v-if="row.latest"
          label="Latest meeting"
          :meeting="row.latest"
          :records="row.latest.records"
          past
        />
      </template>
    </RowList>
    <NotificationSettings />
  </template>
</template>

<style scoped>
.favorite__top {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  justify-content: space-between;
}

.favorite__top span {
  min-width: 0;
}

.favorite__top form {
  flex: none;
  margin: 0;
}

.favorite__none {
  margin: var(--space-1) 0 0;
}
</style>
