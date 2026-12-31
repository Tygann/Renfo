import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { test } from "vitest";
test("account deletion uses live-session authority, reconciles restrictive relational references, and durably scopes media cleanup", async () => {
  const db=new PGlite();
  const fixture=name=>readFileSync(new URL("../fixtures/account-deletion-"+name+".sql",import.meta.url),"utf8");
  const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
  try {
    await db.exec(fixture("schema"));
    for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_guild_feed.sql","_private_guild_events.sql","_private_guild_identity.sql","_private_guild_emblem.sql","_private_guild_edit_details.sql","_private_guild_directory.sql","_private_guild_first_primary.sql","_private_guild_member_titles.sql"]) {
      await db.exec(readFileSync(new URL(files.find(name=>name.endsWith(suffix)),dir),"utf8"));
    }
    await db.exec(fixture("social"));
    await db.exec(readFileSync(new URL(files.find(name=>name.endsWith("_account_deletion_cleanup.sql")),dir),"utf8"));
    await db.exec(fixture("proof"));
  } finally { await db.close(); }
}, 30000);
