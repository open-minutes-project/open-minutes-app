/** Drives sign-up and sign-in over HTTP, for the account tests (ADR 0026). */
import type { Db } from "@pma/db";

import { SoftwarePasskey } from "./authenticator.fixture.ts";
import { createAuth, issueSignUpTicket, type AuthConfig } from "./index.ts";
import { cookiesOf, type Cookie } from "./second-factor.fixture.ts";

export const baseURL = "http://localhost:3000";

/** A browser at the site, with a new IP address for each request. */
export class Visitor {
  readonly #config: AuthConfig;
  #requests = 0;

  constructor(db: Db, config: Partial<AuthConfig> = {}) {
    this.#config = {
      db,
      secret: "test-secret-that-is-at-least-32-characters",
      baseURL,
      signUpsOpen: true,
      ...config,
    };
  }

  /**
   * Calls a Better Auth endpoint.
   * @param path The endpoint, under `/api/auth`.
   * @param cookie The cookies to send.
   * @param body A JSON body, which makes it a POST.
   * @param ip The visitor's address; a new one unless given.
   * @returns The response.
   */
  async call(
    path: string,
    cookie: Cookie = "",
    body?: object,
    ip = `192.0.2.${++this.#requests % 250}`,
  ): Promise<Response> {
    const headers = {
      origin: baseURL,
      "user-agent": "Test Browser",
      "cf-connecting-ip": ip,
      cookie,
    };
    const post = {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify(body),
    };
    return await createAuth(this.#config).handler(
      new Request(`${baseURL}/api/auth${path}`, body ? post : { headers }),
    );
  }

  /**
   * A new sign-up ticket.
   * @param now When it's issued.
   * @returns The ticket.
   */
  async ticket(now = new Date()): Promise<string> {
    return await issueSignUpTicket(this.#config.db, now);
  }

  /**
   * Registers a passkey, on a new account or the signed-in one.
   * @param from A ticket or a session.
   * @param from.ticket The ticket, to create an account.
   * @param from.cookie The session, to add to its account.
   * @returns Its key, the names it was shown, and the site's answer.
   */
  async register(from: { ticket?: string; cookie?: Cookie }) {
    const query = from.ticket ? `?context=${from.ticket}` : "";
    const asked = await this.call(
      `/passkey/generate-register-options${query}`,
      from.cookie,
    );
    if (!asked.ok) return { response: asked, user: null, key: null };
    const options = (await asked.json()) as {
      challenge: string;
      user: { name: string; displayName: string };
    };
    const key = new SoftwarePasskey(baseURL);
    const response = await this.call(
      "/passkey/verify-registration",
      [from.cookie, cookiesOf(asked)].filter(Boolean).join("; "),
      {
        response: key.register(options),
        ...(from.ticket ? { createSession: true } : {}),
      },
    );
    return { response, user: options.user, key };
  }

  /**
   * Signs in with a passkey.
   * @param key The passkey.
   * @returns The site's answer.
   */
  async usePasskey(key: SoftwarePasskey): Promise<Response> {
    const asked = await this.call("/passkey/generate-authenticate-options");
    const options = (await asked.json()) as { challenge: string };
    return await this.call("/passkey/verify-authentication", cookiesOf(asked), {
      response: key.signIn(options),
    });
  }

  /**
   * Signs in with a recovery code.
   * @param code The code, as typed.
   * @param ip The visitor's address.
   * @returns The site's answer.
   */
  async useCode(code: string, ip?: string): Promise<Response> {
    return await this.call("/sign-in/recovery-code", "", { code }, ip);
  }

  /**
   * Creates an account with a passkey.
   * @returns The session, the passkey, and the account's name.
   */
  async signUp() {
    const { response, user, key } = await this.register({
      ticket: await this.ticket(),
    });
    if (!response.ok || !key) throw new Error(await response.text());
    return { cookie: cookiesOf(response), key, name: user.name };
  }

  /**
   * Makes a code for the signed-in person.
   * @param cookie Their session.
   * @returns The code.
   */
  async makeCode(cookie: Cookie): Promise<string> {
    const made = await this.call("/recovery-code/create", cookie, {});
    return ((await made.json()) as { code: string }).code;
  }

  /**
   * Who a session belongs to.
   * @param cookie The session.
   * @returns The session and its user, or null once it has ended.
   */
  async who(cookie: Cookie) {
    return await createAuth(this.#config).api.getSession({
      headers: new Headers({ cookie }),
    });
  }
}
