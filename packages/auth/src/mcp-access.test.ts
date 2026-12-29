import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  call,
  authorizePath,
  config,
  connect,
  cookie,
  guard,
  locationOf,
  redeem,
  reset,
  setUp,
  testDb,
  type Tokens,
} from "./mcp.fixture.ts";
import { MCP_ACCESS, MCP_CONNECT_PAGE } from "./mcp.ts";

beforeAll(setUp);

afterAll(async () => {
  await testDb.dispose();
});

beforeEach(reset);

const everything = [...MCP_ACCESS, "offline_access"].join(" ");

test("an admin can allow less than the app asks for", async () => {
  const tokens = await connect(everything, "research review offline_access");
  const { access } = await guard(tokens.access_token);
  expect(access).toEqual(["research", "review"]);
});

test("a refreshed token gains nothing", async () => {
  const tokens = await connect(everything, "research offline_access");
  const response = await redeem({
    grant_type: "refresh_token",
    refresh_token: tokens.refresh_token,
  });
  const next = (await response.json()) as Tokens;
  expect((await guard(next.access_token)).access).toEqual(["research"]);
  const wider = await redeem({
    grant_type: "refresh_token",
    refresh_token: next.refresh_token,
    scope: "research publish offline_access",
  });
  expect(wider.status).toBe(400);
});

test("asking for more needs the admin again", async () => {
  await connect("research offline_access");
  const same = await call(await authorizePath("research offline_access"), {
    headers: { cookie },
  });
  expect(locationOf(same).searchParams.get("code")).toBeTruthy();
  const more = await call(
    await authorizePath("research publish offline_access"),
    { headers: { cookie } },
  );
  expect(locationOf(more).pathname).toBe(MCP_CONNECT_PAGE);
});

test("narrowing the approval narrows a token already issued", async () => {
  const tokens = await connect("research publish");
  await testDb.db
    .updateTable("auth_oauth_consent")
    .set({ scopes: JSON.stringify(["research"]) })
    .execute();
  expect((await guard(tokens.access_token)).access).toEqual(["research"]);
});

test("once it's required, an admin without a second factor is refused", async () => {
  const { access_token: token } = await connect();
  config.mfaStage = "required";
  expect((await guard(token)).status).toBe(403);
  await testDb.db
    .updateTable("auth_user")
    .set({ two_factor_enabled: 1 })
    .execute();
  expect((await guard(token)).status).toBe(200);
});
