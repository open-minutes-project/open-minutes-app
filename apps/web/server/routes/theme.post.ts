/**
 * Saves the visitor's color theme from the footer form, for browsers without
 * JavaScript (with it, the form sets the cookie itself), then goes back.
 * @param event The current request.
 * @returns A redirect to the page the form was on.
 */
export default defineEventHandler(async (event) => {
  const form = await readFormData(event);
  const theme = parseTheme(form.get("theme"));
  if (theme === "system") {
    deleteCookie(event, themeCookie, { path: "/" });
  } else {
    setCookie(event, themeCookie, theme, {
      maxAge: themeMaxAge,
      sameSite: "lax",
      path: "/",
    });
  }
  const back = form.get("back");
  return sendRedirect(
    event,
    typeof back === "string" && /^\/(?![/\\])/u.test(back) ? back : "/",
    303,
  );
});
