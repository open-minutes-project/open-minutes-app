/**
 * The visitor's color theme, kept in a cookie so the server renders the page
 * in it (no flash of the wrong colors). `app.vue` writes it onto `<html>` as
 * `data-theme`; `main.css` follows the device unless it is `light` or `dark`.
 * @returns The theme as a ref; setting it updates the cookie and the page.
 */
export function useTheme(): Ref<Theme> {
  const cookie = useCookie<string | null>(themeCookie, {
    maxAge: themeMaxAge,
    sameSite: "lax",
    path: "/",
  });
  return computed({
    get: () => parseTheme(cookie.value),
    set: (theme) => {
      cookie.value = theme === "system" ? null : theme;
    },
  });
}
