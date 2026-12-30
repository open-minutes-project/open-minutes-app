/** A software passkey, so tests can register and sign in without a browser. */
import {
  createHash,
  generateKeyPairSync,
  randomBytes,
  sign,
  type KeyObject,
} from "node:crypto";

/** What the site asks of an authenticator, of either kind. */
interface Options {
  challenge: string;
}

const sha256 = (data: string | Buffer) =>
  createHash("sha256").update(data).digest();

/**
 * Encodes a byte string or text of up to 255 bytes as CBOR.
 * @param major CBOR's major type: 2 for bytes, 3 for text.
 * @param data The content.
 * @returns The encoded value.
 */
function cbor(major: 2 | 3, data: Buffer): Buffer {
  const type = major * 32;
  const head =
    data.length < 24 ? [type + data.length] : [type + 24, data.length];
  return Buffer.concat([Buffer.from(head), data]);
}

const text = (value: string) => cbor(3, Buffer.from(value));

/** One passkey on one site. */
export class SoftwarePasskey {
  readonly id = randomBytes(16);
  readonly #origin: string;
  readonly #privateKey: KeyObject;
  readonly #publicKey: { x: Buffer; y: Buffer };

  constructor(origin: string) {
    this.#origin = origin;
    const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.#privateKey = pair.privateKey;
    const { x = "", y = "" } = pair.publicKey.export({ format: "jwk" });
    this.#publicKey = {
      x: Buffer.from(x, "base64url"),
      y: Buffer.from(y, "base64url"),
    };
  }

  /**
   * The browser's record of what was asked.
   * @param type The ceremony.
   * @param challenge The site's challenge.
   * @returns JSON.
   */
  #clientData(type: string, challenge: string): Buffer {
    return Buffer.from(
      JSON.stringify({ type, challenge, origin: this.#origin }),
    );
  }

  /**
   * The authenticator's statement: this site, with the person verified.
   * @param flags Present and verified, plus 0x40 with a new credential.
   * @returns The bytes before any credential.
   */
  #authenticatorData(flags: number): Buffer {
    const site = sha256(new URL(this.#origin).hostname);
    return Buffer.concat([site, Buffer.from([flags, 0, 0, 0, 0])]);
  }

  /**
   * Answers a request to register.
   * @param options What the site sent.
   * @returns The response to send back.
   */
  register(options: Options): object {
    const { x, y } = this.#publicKey;
    const key = Buffer.concat([
      // { kty: EC2, alg: ES256, crv: P-256, x, y }
      Buffer.from([0xa5, 1, 2, 3, 0x26, 0x20, 1, 0x21]),
      cbor(2, x),
      Buffer.from([0x22]),
      cbor(2, y),
    ]);
    const data = Buffer.concat([
      this.#authenticatorData(0x45),
      Buffer.alloc(16),
      Buffer.from([0, this.id.length]),
      this.id,
      key,
    ]);
    const attestation = Buffer.concat([
      Buffer.from([0xa3]),
      text("fmt"),
      text("none"),
      text("attStmt"),
      Buffer.from([0xa0]),
      text("authData"),
      cbor(2, data),
    ]);
    return this.#credential({
      clientDataJSON: this.#clientData("webauthn.create", options.challenge),
      attestationObject: attestation,
    });
  }

  /**
   * Answers a request to sign in.
   * @param options What the site sent.
   * @returns The response to send back.
   */
  signIn(options: Options): object {
    const clientDataJSON = this.#clientData("webauthn.get", options.challenge);
    const authenticatorData = this.#authenticatorData(0x05);
    const signed = Buffer.concat([authenticatorData, sha256(clientDataJSON)]);
    return this.#credential({
      clientDataJSON,
      authenticatorData,
      signature: sign("sha256", signed, this.#privateKey),
    });
  }

  /**
   * Wraps an answer the way browsers do.
   * @param response The binary fields.
   * @returns JSON for the site.
   */
  #credential(response: Record<string, Buffer>): object {
    const id = this.id.toString("base64url");
    return {
      id,
      rawId: id,
      type: "public-key",
      clientExtensionResults: {},
      response: Object.fromEntries(
        Object.entries(response).map(([name, value]) => [
          name,
          value.toString("base64url"),
        ]),
      ),
    };
  }
}
