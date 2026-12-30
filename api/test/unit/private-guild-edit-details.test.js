import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("unified Guild edit is one atomic authorized save with exact snapshots, legacy compatibility and private badge preservation",async()=>{
 const db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');create table public.festivals(id integer primary key,name text,is_published boolean);grant select on public.profiles,public.festivals to service_role;grant usage on schema auth to service_role;");
  const [a,b,c,d,e,g,h,legacy,unclaimed]=[1,2,3,4,5,100,101,102,103].map(uid);
  for(const u of [a,b,c,d,e]){await db.query("insert into auth.users values($1,false)",[u]);await db.query("insert into public.profiles(id,username) values($1,'fixture')",[u]);}
  const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
  const migrate=async suffix=>db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
  for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_guild_feed.sql","_private_guild_events.sql","_private_guild_identity.sql","_private_guild_emblem.sql"])await migrate(suffix);
  let seq=500;
  const call=async(actor,op,args={},rpc="renfo_guild_identity_command")=>(await db.query(`select public.${rpc}($1,$2,$3) result`,[actor,op,JSON.stringify({...args,requestId:args.requestId??uid(seq++)})])).rows[0].result;
  const edit=(actor,args)=>call(actor,"edit_guild_details",args,"renfo_guild_edit_details");
  const detail=async(actor,guildId)=>(await call(actor,"detail",{guildId})).guild;
  const badge=async(actor,targets)=>(await db.query("select public.renfo_guild_badges($1,$2::uuid[]) result",[actor,targets])).rows[0].result;
  const raw=async id=>(await db.query("select name,description,tag,crest,emblem_color,emblem_shape,tag_changed_at::text from renfo_guilds_private.guilds where id=$1",[id])).rows[0];
  const snap=(guild,name,description,identity)=>({guildId:guild,name,description,expectedName:name,expectedDescription:description,...(identity?{identity}:{})});
  const visual=(tag,crest,emblemColor,emblemShape)=>({tag,crest,emblemColor,emblemShape,expectedTag:tag,expectedCrest:crest,expectedEmblemColor:emblemColor,expectedEmblemShape:emblemShape});
  await db.exec("set role service_role");
  expect(await call(a,"create",{requestId:g,name:"Guild A",description:"Old",tag:"ALFA",crest:"oak",emblemColor:"forest",emblemShape:"shield"},"renfo_guild_emblem_command")).toEqual({ok:true,guildId:g});
  expect(await call(d,"create",{requestId:h,name:"Guild B",description:"",tag:"TAKEN",crest:"sun"})).toEqual({ok:true,guildId:h});
  expect(await call(a,"create",{requestId:legacy,name:"Legacy",description:"",tag:"OLD1",crest:"moon"})).toEqual({ok:true,guildId:legacy});
  expect(await call(a,"create",{requestId:unclaimed,name:"Unclaimed",description:""})).toEqual({ok:true,guildId:unclaimed});
  await db.query("insert into renfo_guilds_private.members(guild_id,user_id,admin) values($1,$2,true),($1,$3,false),($4,$2,true)",[g,b,c,unclaimed]);
  await db.query("insert into renfo_friends_private.edges(low_id,high_id,requester,accepted) values($1,$2,$1,true)",[a,c]);
  expect(await call(c,"set_primary",{guildId:g})).toEqual({ok:true,guildId:g});
  expect(await call(c,"set_badge_visibility",{guildId:g,visible:true})).toEqual({ok:true,guildId:g});
  const before=await raw(g);const beforeBadge=await badge(a,[c]);
  await db.exec("reset role");await migrate("_private_guild_edit_details.sql");await db.exec("set role service_role");
  expect(await raw(g)).toEqual(before);expect(await badge(a,[c])).toEqual(beforeBadge);
  const proposal={...snap(g,"Guild A","Old",{...visual("ALFA","oak","forest","shield"),crest:"sun",emblemColor:"ocean",emblemShape:"hexagon"}),name:"New Guild",description:"New details",requestId:uid(900)};
  const assertUnchanged=async actorArgs=>{const before=await raw(g);const result=await edit(...actorArgs);expect(await raw(g)).toEqual(before);return result;};
  expect(await assertUnchanged([b,proposal])).toEqual({error:"unavailable"});expect(await assertUnchanged([c,proposal])).toEqual({error:"unavailable"});expect(await assertUnchanged([e,proposal])).toEqual({error:"unavailable"});
  expect(await assertUnchanged([a,{...proposal,name:"I will kill you"}])).toEqual({error:"content_rejected"});
  expect(await assertUnchanged([a,{...proposal,description:"x".repeat(501)}])).toEqual({error:"invalid_request"});
  expect(await assertUnchanged([a,{...proposal,identity:{...proposal.identity,tag:"1BAD"}}])).toEqual({error:"invalid_tag"});
  expect(await assertUnchanged([a,{...proposal,identity:{...proposal.identity,emblemShape:"triangle"}}])).toEqual({error:"invalid_request"});
  expect(await assertUnchanged([a,{...proposal,identity:null}])).toEqual({error:"invalid_request"});
  expect(await assertUnchanged([a,{...proposal,expectedName:"Stale"}])).toEqual({error:"refresh_required"});
  expect(await assertUnchanged([a,{...proposal,identity:{...proposal.identity,expectedEmblemColor:"gold"}}])).toEqual({error:"refresh_required"});
  expect(await assertUnchanged([a,{...proposal,identity:{...proposal.identity,tag:"NEXT"}}])).toEqual({error:"tag_rename_wait"});
  await db.query("update renfo_guilds_private.guilds set tag_changed_at=now()-interval '25 hours' where id=$1",[g]);
  const oldEpoch=(await raw(g)).tag_changed_at;
  expect(await assertUnchanged([a,{...proposal,identity:{...proposal.identity,tag:"TAKEN"}}])).toEqual({error:"tag_unavailable"});
  expect((await db.query("select count(*)::int n from renfo_guilds_private.receipts where actor_id=$1 and request_id=$2",[a,proposal.requestId])).rows[0].n).toBe(0);
  expect(await edit(a,proposal)).toEqual({ok:true,guildId:g});expect(await edit(a,proposal)).toEqual({ok:true,guildId:g});
  expect(await raw(g)).toMatchObject({name:"New Guild",description:"New details",tag:"ALFA",crest:"sun",emblem_color:"ocean",emblem_shape:"hexagon",tag_changed_at:oldEpoch});
  expect(await assertUnchanged([a,{...proposal,description:"Changed retry"}])).toEqual({error:"refresh_required"});
  const receipt=(await db.query("select op,args from renfo_guilds_private.receipts where actor_id=$1 and request_id=$2",[a,proposal.requestId])).rows[0];expect(receipt.op).toBe("edit_guild_details");expect(Object.keys(receipt.args)).toEqual(["digest"]);
  expect(await badge(a,[c])).toEqual({[c]:{tag:"ALFA",crest:"sun",emblemColor:"ocean",emblemShape:"hexagon"}});expect((await call(c,"list")).badgeVisible).toBe(true);expect(await badge(e,[c])).toEqual({});
  // A manager may edit metadata only, including an unclaimed Guild, while
  // members and outsiders never gain authority or visibility.
  expect(await edit(b,{...snap(g,"New Guild","New details"),name:"Admin rename"})).toEqual({ok:true,guildId:g});
  expect(await edit(b,{...snap(unclaimed,"Unclaimed",""),description:"Admin metadata"})).toEqual({ok:true,guildId:unclaimed});
  expect((await raw(unclaimed)).tag).toBeNull();
  expect(await edit(a,{...snap(unclaimed,"Unclaimed","Admin metadata"),name:"Owner metadata"})).toEqual({ok:true,guildId:unclaimed});
  expect((await raw(unclaimed)).tag).toBeNull();
  expect(await edit(c,{...snap(g,"Admin rename","New details"),name:"Member edit"})).toEqual({error:"unavailable"});
  expect(await edit(e,{...snap(g,"Admin rename","New details"),name:"Outsider edit"})).toEqual({error:"unavailable"});
  expect(await edit(a,{...snap(unclaimed,"Owner metadata","Admin metadata"),identity:{tag:"NEW1",crest:"crown",emblemColor:"gold",emblemShape:"circle",expectedTag:null}})).toEqual({ok:true,guildId:unclaimed});
  expect(await raw(unclaimed)).toMatchObject({tag:"NEW1",crest:"crown",emblem_color:"gold",emblem_shape:"circle"});
  // Tag-only edit on untouched legacy fallback does not create overrides.
  await db.query("update renfo_guilds_private.guilds set tag_changed_at=now()-interval '25 hours' where id=$1",[legacy]);
  expect(await edit(a,{...snap(legacy,"Legacy","",{...visual("OLD1","moon","indigo","shield"),tag:"OLD2"}),name:"Legacy renamed"})).toEqual({ok:true,guildId:legacy});
  expect(await raw(legacy)).toMatchObject({name:"Legacy renamed",tag:"OLD2",crest:"moon",emblem_color:null,emblem_shape:null});
  // Exact old RPC remains functional; its intervening change makes a stale
  // unified form fail rather than overwrite an admin or emblem update.
  expect(await call(b,"edit",{guildId:g,name:"Legacy edit",description:"New details"})).toEqual({ok:true,guildId:g});
  expect(await edit(a,{...snap(g,"Admin rename","New details"),name:"Stale overwrite"})).toEqual({error:"refresh_required"});
  expect(await call(a,"set_identity",{guildId:g,expectedTag:"ALFA",tag:"ALFA",crest:"rose"})).toEqual({ok:true,guildId:g});
  expect(await edit(a,{...snap(g,"Legacy edit","New details",{...visual("ALFA","sun","ocean","hexagon"),emblemShape:"circle"})})).toEqual({error:"refresh_required"});
  expect(await raw(g)).toMatchObject({name:"Legacy edit",crest:"rose",emblem_color:"ocean",emblem_shape:"hexagon"});
  // Existing shared quota remains one per editor write, with no partial save.
  await db.query("insert into renfo_guilds_private.quota(actor_id,attempts,until_at) values($1,30,now()+interval '15 minutes') on conflict(actor_id) do update set attempts=30,until_at=excluded.until_at",[a]);
  expect(await assertUnchanged([a,{...snap(g,"Legacy edit","New details"),name:"Throttled"}])).toEqual({error:"try_later"});
  await db.query("delete from renfo_guilds_private.quota where actor_id=$1",[a]);
  expect(await call(a,"demote",{guildId:g,targetId:b})).toEqual({ok:true,guildId:g});
  expect(await edit(b,{...snap(g,"Legacy edit","New details"),name:"Demoted"})).toEqual({error:"unavailable"});
  expect(await call(a,"transfer",{guildId:g,targetId:b})).toEqual({ok:true,guildId:g});
  expect(await edit(a,{...snap(g,"Legacy edit","New details",visual("ALFA","rose","ocean","hexagon")),name:"Former owner"})).toEqual({error:"unavailable"});
  expect(await edit(b,{...snap(g,"Legacy edit","New details",{...visual("ALFA","rose","ocean","hexagon"),tag:"NEW2"}),name:"New owner"})).toEqual({ok:true,guildId:g});
  expect(await raw(g)).toMatchObject({name:"New owner",tag:"NEW2"});expect((await raw(g)).tag_changed_at).not.toBe(oldEpoch);
  expect(await badge(a,[c])).toEqual({[c]:{tag:"NEW2",crest:"rose",emblemColor:"ocean",emblemShape:"hexagon"}});expect((await call(c,"list")).badgeVisible).toBe(true);
  await db.exec("reset role;set role authenticated");await expect(edit(a,proposal)).rejects.toThrow(/permission denied/);
  await db.exec("reset role;set role anon");await expect(edit(a,proposal)).rejects.toThrow(/permission denied/);
  await db.exec("reset role;set role service_role");expect((await db.query("select relrowsecurity from pg_class where oid='renfo_guilds_private.guilds'::regclass")).rows[0].relrowsecurity).toBe(true);
  expect((await detail(b,g)).name).toBe("New owner");
 }finally{await db.close();}
},40000);
