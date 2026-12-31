import { stubMobileApp } from "./app-fixture.js";
export const gid = "00000000-0000-4000-8000-000000000123";
export async function enterGuild(
  page,
  { width = 390, primary = false, onMutation = () => {}, guildRoute } = {},
) {
  await page.setViewportSize({ width, height: 844 });
  await stubMobileApp(page, { standaloneApp: true });
  await page.route("**/src/lib/auth.js", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `
 const session={user:{id:"owner",email:"owner@example.invalid"},access_token:"fixture-token"};
 export const isAuthConfigured=()=>true;export const getCurrentSession=async()=>session;
 export const getCurrentProfile=async()=>({username:"Fixture",role:"user"});export const onAuthStateChange=()=>{};
 export const signInWithPassword=async()=>{};export const signOut=async()=>{};export const signUpWithPassword=async()=>{};
 export const updateCurrentAvatar=async()=>{};export const updateCurrentProfile=async()=>{};export const updateCurrentPassword=async()=>{};export const updateCurrentEmail=async()=>{};
 `,
    }),
  );
  await page.route("**/api/festival-badges", (r) => r.fulfill({ json: [] }));
  await page.route("**/api/friends", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "availability"
          ? { enabled: true }
          : { people: [], blocked: [] },
    }),
  );
  const guild = {
    id: gid,
    name: "Fixture Guild",
    description: "Across faires",
    role: "owner",
    tag: "OAK1",
    crest: "oak",
    emblemColor: "forest",
    emblemShape: "shield",
  };
  await page.route("**/api/guild-directory", (r) =>
    r.fulfill({
      json:
        r.request().postDataJSON().op === "visibility"
          ? { discoverable: false }
          : { items: [], hasMore: false },
    }),
  );
  const other = {
    ...guild,
    id: "00000000-0000-4000-8000-000000000124",
    name: "Other Guild",
    tag: "OAK2",
    role: "member",
  };
  await page.route("**/api/guilds", (r) => {
    if (guildRoute) return guildRoute(r, guild, other);
    const body = r.request().postDataJSON();
    if (!["list", "detail", "own_badge"].includes(body.op)) onMutation(body);
    return r.fulfill({
      json:
        body.op === "list"
          ? {
              guilds: primary ? [guild, other] : [guild],
              invites: [],
              hasMoreGuilds: false,
              primaryGuildId: primary ? gid : null,
            }
          : {
              guild: body.guildId === other.id ? other : guild,
              members: [],
              pendingInvites: [],
              hasMoreMembers: false,
              canClaim: false,
              primaryGuildId: primary ? gid : null,
            },
    });
  });
  await page.goto("/");
  await page.locator("#accountOpenBtn").click();
  await page.getByRole("button", { name: "Open account", exact: true }).click();
  await page
    .locator("#settingsAccountView")
    .getByRole("button", { name: "Guilds", exact: true })
    .click();
  if (!primary)
    await page.getByRole("button", { name: "Fixture Guild", exact: true }).click();
}
