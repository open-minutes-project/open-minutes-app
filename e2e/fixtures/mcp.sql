-- An app already known to MCP sign-in. Real apps publish a document at an
-- https address, which the e2e server can't fetch.
INSERT OR IGNORE INTO auth_oauth_resource (id, identifier, name)
VALUES ('e2e-mcp', 'http://localhost:3000/mcp', 'E2E MCP');

INSERT OR IGNORE INTO auth_oauth_client (
  id, client_id, name, redirect_uris, token_endpoint_auth_method,
  application_type, grant_types, response_types
) VALUES (
  'e2e-mcp-client', 'e2e-mcp-client', 'E2E Assistant',
  '["http://127.0.0.1:4321/callback"]', 'none', 'native',
  '["authorization_code","refresh_token"]', '["code"]'
);

INSERT OR IGNORE INTO auth_oauth_client_resource (id, client_id, resource_id)
VALUES ('e2e-mcp-link', 'e2e-mcp-client', 'http://localhost:3000/mcp');
