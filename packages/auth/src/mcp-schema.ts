/**
 * Table and column names for MCP sign-in, matching the `oauth_mcp` migration
 * (ADR 0007). A unit test checks them.
 */

/**
 * Maps camelCase fields to snake_case columns, keeping acronyms whole
 * (`requirePKCE` is `require_pkce`).
 * @param names Better Auth's field names for one model.
 * @returns A `fields` option for that model.
 */
function columns(names: string[]): Record<string, string> {
  return Object.fromEntries(
    names.map((name) => [
      name,
      name.replaceAll(/[A-Z]+/gu, (c) => `_${c.toLowerCase()}`),
    ]),
  );
}

/** The JWT plugin's table: the keys that sign access tokens. */
export const jwtSchema = {
  jwks: {
    modelName: "auth_jwks",
    fields: columns(["publicKey", "privateKey", "createdAt", "expiresAt"]),
  },
};

/** The OAuth plugin's tables. */
export const oauthSchema = {
  oauthClient: {
    modelName: "auth_oauth_client",
    fields: columns([
      "clientId",
      "clientSecret",
      "clientDiscoveryId",
      "skipConsent",
      "enableEndSession",
      "subjectType",
      "clientCredentialsScopes",
      "userId",
      "createdAt",
      "updatedAt",
      "softwareId",
      "softwareVersion",
      "softwareStatement",
      "redirectUris",
      "postLogoutRedirectUris",
      "backchannelLogoutUri",
      "backchannelLogoutSessionRequired",
      "tokenEndpointAuthMethod",
      "applicationType",
      "jwksUri",
      "grantTypes",
      "responseTypes",
      "requirePKCE",
      "dpopBoundAccessTokens",
      "referenceId",
    ]),
  },
  oauthResource: {
    modelName: "auth_oauth_resource",
    fields: columns([
      "accessTokenTtl",
      "refreshTokenTtl",
      "signingAlgorithm",
      "signingKeyId",
      "allowedScopes",
      "customClaims",
      "dpopBoundAccessTokensRequired",
      "createdAt",
      "updatedAt",
      "policyVersion",
    ]),
  },
  oauthClientResource: {
    modelName: "auth_oauth_client_resource",
    fields: columns(["clientId", "resourceId", "createdAt"]),
  },
  oauthRefreshToken: {
    modelName: "auth_oauth_refresh_token",
    fields: columns([
      "clientId",
      "sessionId",
      "userId",
      "referenceId",
      "authorizationCodeId",
      "requestedUserInfoClaims",
      "expiresAt",
      "createdAt",
      "rotatedAt",
      "rotationReplayResponse",
      "rotationReplayExpiresAt",
      "authTime",
    ]),
  },
  oauthAccessToken: {
    modelName: "auth_oauth_access_token",
    fields: columns([
      "clientId",
      "sessionId",
      "userId",
      "referenceId",
      "authorizationCodeId",
      "requestedUserInfoClaims",
      "refreshId",
      "expiresAt",
      "createdAt",
    ]),
  },
  oauthConsent: {
    modelName: "auth_oauth_consent",
    fields: columns([
      "clientId",
      "userId",
      "referenceId",
      "requestedUserInfoClaims",
      "createdAt",
      "updatedAt",
    ]),
  },
  oauthClientAssertion: {
    modelName: "auth_oauth_client_assertion",
    fields: columns(["expiresAt"]),
  },
};
