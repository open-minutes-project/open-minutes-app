/** Why this browser can't show notifications, or whether it does. */
export type NotificationState =
  /** Not known until the page runs in the browser. */
  | "checking"
  | "unsupported"
  /** An iPhone or iPad, where only a site on the Home Screen may. */
  | "needs-home-screen"
  | "blocked"
  | "off"
  | "on";

/**
 * Whether this is an iPhone or iPad browser, outside a Home Screen app. An
 * iPad says it's a Mac, but no Mac has a touch screen.
 * @returns True when adding the site to the Home Screen would help.
 */
function needsHomeScreen(): boolean {
  const { userAgent, maxTouchPoints } = navigator;
  const isApple =
    /iPhone|iPad|iPod/u.test(userAgent) ||
    (/Macintosh/u.test(userAgent) && maxTouchPoints > 1);
  return isApple && !matchMedia("(display-mode: standalone)").matches;
}

/**
 * This browser's subscription, if it has one.
 * @returns The subscription.
 */
async function subscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration("/");
  return (await registration?.pushManager.getSubscription()) ?? null;
}

/**
 * Whether this browser can show notifications at all.
 * @returns True when it has what they need.
 */
function isSupported(): boolean {
  return (
    "serviceWorker" in navigator &&
    "PushManager" in globalThis &&
    "Notification" in globalThis
  );
}

/**
 * Subscribes this browser and gives the site its address.
 * @param publicKey The site's key.
 * @returns Nothing; throws when either fails, leaving no subscription.
 */
async function subscribe(publicKey: string | null): Promise<void> {
  await navigator.serviceWorker.register("/notifications.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  const made = await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: publicKey,
  });
  try {
    const body = made.toJSON();
    await $fetch("/api/notifications", { method: "POST", body });
  } catch (error) {
    await made.unsubscribe();
    throw error;
  }
}

/**
 * Turns notifications on and off in this browser. Asks for permission only
 * when `turnOn` is called, which must be straight from a press.
 * @returns The state, whether the site can send any, and what a person can do.
 */
export async function useNotifications() {
  // Awaited last: a composable can't add hooks once it has waited.
  const request = useFetch("/api/notifications", { key: "notifications" });
  const { data, refresh } = request;
  const ready = computed(() => Boolean(data.value?.publicKey));
  const state = ref<NotificationState>("checking");

  /** Works out the state, and ends what only one side still knows of. */
  async function check(): Promise<void> {
    if (!isSupported()) {
      state.value = needsHomeScreen() ? "needs-home-screen" : "unsupported";
      return;
    }
    const here = await subscription();
    const isOn = data.value?.devices.some((d) => d.current) ?? false;
    if (isOn && here && Notification.permission === "granted") {
      state.value = "on";
      return;
    }
    await here?.unsubscribe();
    if (isOn) {
      const body = { device: "this" };
      await $fetch("/notifications/off", { method: "POST", body });
      await refresh();
    }
    state.value = Notification.permission === "denied" ? "blocked" : "off";
  }

  /** Asks for permission, then subscribes. */
  async function turnOn(): Promise<void> {
    if ((await Notification.requestPermission()) === "granted") {
      await subscribe(data.value?.publicKey ?? null);
      await refresh();
    }
    await check();
  }

  onMounted(() => {
    check().catch(() => {
      state.value = "unsupported";
    });
  });

  await request;
  return { state, ready, turnOn };
}
