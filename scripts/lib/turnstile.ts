/**
 * Finds or creates the Turnstile widget that guards the sign-in form
 * (ADR 0012), through Cloudflare's API with the deploy token. Needs the
 * token's "Account: Turnstile: Edit" permission; without it, the deploy
 * carries on and sign-in works without Turnstile.
 */

const WIDGET_NAME = "Open Minutes Project sign-in";

/** A widget's public site key and its secret, for the server's checks. */
export interface TurnstileKeys {
  siteKey: string;
  secretKey: string;
}

interface ApiResponse<T> {
  success: boolean;
  result: T;
  errors: { message: string }[];
}

/**
 * Calls Cloudflare's API.
 * @param path Under `/client/v4/accounts/{account}/challenges/widgets`.
 * @param init The method and body.
 * @returns The response's `result`.
 */
async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!account || !token) {
    throw new Error(
      "CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN are needed",
    );
  }
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${account}/challenges/widgets${path}`,
    {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
    },
  );
  const body = (await response.json()) as ApiResponse<T>;
  if (!body.success) {
    throw new Error(body.errors.map((e) => e.message).join("; "));
  }
  return body.result;
}

/**
 * Finds the sign-in widget by name, or creates it for the site's domains.
 * @param domains Hostnames the widget may run on.
 * @returns Its keys, or undefined when the token can't manage Turnstile.
 */
export async function ensureTurnstile(
  domains: string[],
): Promise<TurnstileKeys | undefined> {
  try {
    const widgets =
      await api<{ sitekey: string; name: string }[]>("?per_page=100");
    const found = widgets.find((w) => w.name === WIDGET_NAME);
    const widget = found
      ? await api<{ sitekey: string; secret: string }>(`/${found.sitekey}`)
      : await api<{ sitekey: string; secret: string }>("", {
          method: "POST",
          body: JSON.stringify({
            name: WIDGET_NAME,
            domains,
            mode: "managed",
          }),
        });
    return { siteKey: widget.sitekey, secretKey: widget.secret };
  } catch (error) {
    console.warn(
      `Turnstile isn't set up, so sign-in runs without it: ${(error as Error).message}`,
    );
    return undefined;
  }
}
