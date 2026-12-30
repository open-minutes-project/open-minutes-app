/** The browser's side of signing in and creating accounts (ADR 0026). */
import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";

/**
 * Shows the browser's passkey prompt and signs in with what's chosen.
 * @returns Nothing; throws when it's cancelled or refused.
 */
export async function signInWithPasskey(): Promise<void> {
  const optionsJSON = await $fetch<PublicKeyCredentialRequestOptionsJSON>(
    "/api/auth/passkey/generate-authenticate-options",
    { retry: 0 },
  );
  const response = await startAuthentication({ optionsJSON });
  await $fetch("/api/auth/passkey/verify-authentication", {
    method: "POST",
    body: { response },
  });
}

/**
 * Shows the browser's prompt to make a passkey, and registers it.
 * @param passkey What it's for.
 * @param passkey.name What to call it on the signed-in person's account.
 * @param passkey.ticket A sign-up ticket, to create an account instead.
 * @returns Nothing; throws when it's cancelled or refused.
 */
export async function registerPasskey(
  passkey: { name: string } | { ticket: string },
): Promise<void> {
  const signUp = "ticket" in passkey;
  const optionsJSON = await $fetch<PublicKeyCredentialCreationOptionsJSON>(
    "/api/auth/passkey/generate-register-options",
    { retry: 0, query: signUp ? { context: passkey.ticket } : {} },
  );
  const response = await startRegistration({ optionsJSON });
  await $fetch("/api/auth/passkey/verify-registration", {
    method: "POST",
    body: signUp
      ? { response, createSession: true }
      : { response, name: passkey.name },
  });
}

/**
 * The status of a failed request.
 * @param caught What was thrown.
 * @returns The HTTP status; undefined when it wasn't a request, such as a
 *   closed passkey prompt.
 */
export function failedStatus(caught: unknown): number | undefined {
  return (caught as { statusCode?: number } | null)?.statusCode;
}

/**
 * Opens a page after signing in or out. A full load, so nothing fetched for
 * the previous visitor is kept.
 * @param path A path on this site.
 * @returns Nothing.
 */
export function openAs(path: string): void {
  globalThis.location.assign(path);
}
