import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("notification binding, eligibility, revocation and provider claims are owner-scoped and fail closed",async()=>{
 const db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create role fixture_auth_admin;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');grant select on public.profiles to service_role;grant usage on schema auth to fixture_auth_admin,service_role;grant select,delete on auth.users to fixture_auth_admin;");
  const [a,b,c,anon,g,installB,installC]=[1,2,3,4,100,201,202].map(uid);
  for(const [i,u] of [a,b,c,anon].entries()){
   await db.query("insert into auth.users values($1,$2)",[u,u===anon]);await db.query("insert into public.profiles(id,username) values($1,$2)",[u,"Fixture"+i]);
  }
  const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
  for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_guild_feed.sql","_private_social_messages.sql","_private_social_notifications.sql"])
   await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
  const call=async(fn,actor,op,args={})=>(await db.query(`select public.${fn}($1,$2,$3) r`,[actor,op,JSON.stringify(args)])).rows[0].r;
  const device=(actor,op,args)=>call("renfo_notification_device_command",actor,op,args);
  const delivery=async(op,args={})=>(await db.query("select public.renfo_notification_delivery_command($1,$2) r",[op,JSON.stringify(args)])).rows[0].r;
  const message=(actor,kind,targetId,op,args={})=>call("renfo_message_command",actor,op,{kind,targetId,...args});
  const friend=(actor,op,args)=>call("renfo_friend_command",actor,op,args);
  const feed=(actor,op,args)=>call("renfo_guild_feed_command",actor,op,{guildId:g,...args});
  const proof="b".repeat(64), token="a".repeat(64), cfg={installationId:installB,proof,generation:2,deviceToken:token,environment:"production",directMessages:true,guildMessages:true,announcements:true};
  const count=async()=> (await db.query("select count(*)::int n from renfo_notifications_private.outbox where status in ('pending','claimed','sending')")).rows[0].n;
  const claim=async()=> (await delivery("claim")).items[0];
  const send=async(kind,targetId,id)=>message(a,kind,targetId,"send",{messageId:id,body:"Fixture private message"});
  await db.query("insert into renfo_guilds_private.guilds(id,owner_id,name) values($1,$2,'Fixture Guild')",[g,a]);
  await db.query("insert into renfo_guilds_private.members(guild_id,user_id) values($1,$2),($1,$3)",[g,a,b]);
  for(const role of ["anon","authenticated"]){
   await db.exec("set role "+role);
   await expect(device(b,"register",cfg)).rejects.toThrow(/permission denied/);
   await expect(delivery("claim")).rejects.toThrow(/permission denied/);
   await expect(db.exec("select * from renfo_notifications_private.installations")).rejects.toThrow(/permission denied/);
  }
  await db.exec("set role service_role");
  expect(await device(anon,"register",cfg)).toEqual({error:"not_signed_in"});
  expect(await device(b,"register",{...cfg,directMessages:false,guildMessages:false,announcements:false})).toEqual({error:"invalid_request"});
  expect(await device(b,"register",cfg)).toEqual({error:"refresh_required"});
  expect(await device(b,"reserve",{installationId:installB,proof,generation:1})).toEqual({ok:true});
  const registered=await device(b,"register",cfg);
  expect(registered.ok).toBe(true);expect(Object.keys(registered).sort()).toEqual(["leaseUntil","ok"]);
  expect(await device(b,"register",cfg)).toEqual(registered);
  expect(await device(c,"register",{...cfg,generation:3,proof:"c".repeat(64)})).toEqual({error:"refresh_required"});
  expect(await device(c,"reserve",{installationId:installC,proof:"c".repeat(64),generation:1})).toEqual({ok:true});
  expect(await device(c,"register",{...cfg,installationId:installC,proof:"c".repeat(64)})).toEqual({error:"refresh_required"});
  // First registration after a concurrent logout is fenced even if no token
  // was previously bound (reservation exists before APNs request).
  expect(await device(null,"revoke",{installationId:installC,proof:"c".repeat(64),generation:3})).toEqual({ok:true});
  expect(await device(c,"register",{...cfg,installationId:installC,proof:"c".repeat(64),deviceToken:"e".repeat(64),generation:2})).toEqual({error:"refresh_required"});
  expect(await device(null,"revoke",{installationId:installB,proof:"c".repeat(64),generation:8})).toEqual({ok:true});
  expect((await db.query("select owner_id,proof_hash from renfo_notifications_private.installations where id=$1",[installB])).rows[0]).toMatchObject({owner_id:b});
  expect((await db.query("select proof_hash from renfo_notifications_private.installations where id=$1",[installB])).rows[0].proof_hash).not.toBe(proof);
  expect(await send("friend",b,uid(301))).toEqual({error:"unavailable"});
  await friend(a,"request",{targetId:b,username:"Fixture1",requestId:uid(310)});
  await friend(b,"accept",{targetId:a,requestId:uid(311)});
  expect(await send("friend",b,uid(301))).toEqual({ok:true,id:uid(301)});
  expect(await send("friend",b,uid(301))).toEqual({ok:true,id:uid(301)});
  expect(await count()).toBe(1);
  const first=await claim();
  expect(Object.keys(first).sort()).toEqual(["claimId","id"]);
  // Mute after enqueue, before provider call: no token is released.
  await message(b,"friend",a,"mute",{muted:true});
  expect(await delivery("preflight",first)).toEqual({eligible:false});
  expect(await count()).toBe(0);
  await message(b,"friend",a,"mute",{muted:false});
  expect(await send("friend",b,uid(302))).toEqual({ok:true,id:uid(302)});
  const readClaim=await claim();
  await message(b,"friend",a,"read",{messageId:uid(302)});
  expect(await delivery("preflight",readClaim)).toEqual({eligible:false});
  expect(await send("friend",b,uid(303))).toEqual({ok:true,id:uid(303)});
  const sending=await claim();
  expect(await delivery("preflight",sending)).toMatchObject({eligible:true,deviceToken:token,environment:"production"});
  expect(await delivery("preflight",sending)).toEqual({eligible:false});
  expect((await delivery("claim")).items).toEqual([]);
  expect(await delivery("settle",{...sending,outcome:"ambiguous"})).toEqual({ok:true});
  expect((await delivery("claim")).items).toEqual([]);
  expect(await send("friend",b,uid(304))).toEqual({ok:true,id:uid(304)});
  const blocked=await claim();
  await friend(a,"block",{targetId:b,requestId:uid(312)});
  expect(await delivery("preflight",blocked)).toEqual({eligible:false});
  await friend(a,"unblock",{targetId:b,requestId:uid(313)});
  await friend(a,"request",{targetId:b,username:"Fixture1",requestId:uid(314)});
  await friend(b,"accept",{targetId:a,requestId:uid(315)});
  expect(await send("guild",g,uid(305))).toEqual({ok:true,id:uid(305)});
  const leave=await claim();
  await db.query("delete from renfo_guilds_private.members where guild_id=$1 and user_id=$2",[g,b]);
  expect(await delivery("preflight",leave)).toEqual({eligible:false});
  await db.query("insert into renfo_guilds_private.members(guild_id,user_id,joined_at) values($1,$2,clock_timestamp())",[g,b]);
  // The separately approved announcement preference migration is optional
  // at this exact point: absence fails closed without breaking a feed pin.
  const oldPost=uid(400);
  await feed(a,"create",{itemId:oldPost,requestId:uid(401),body:"Old fixture announcement"});
  await feed(a,"pin",{itemId:oldPost,requestId:uid(402),pinned:true});expect(await count()).toBe(0);
  await db.exec("reset role");
  const announcementMigration=files.find(n=>n.endsWith("_guild_announcement_preferences.sql"));
  if(announcementMigration)await db.exec(readFileSync(new URL(announcementMigration,dir),"utf8"));
  else await db.exec("create table renfo_guilds_private.announcement_preferences(guild_id uuid not null,user_id uuid not null,enabled boolean not null default false,primary key(guild_id,user_id),foreign key(guild_id,user_id) references renfo_guilds_private.members(guild_id,user_id) on delete cascade);alter table renfo_guilds_private.announcement_preferences enable row level security;grant select,insert,update,delete on renfo_guilds_private.announcement_preferences to service_role;");
  await db.exec("set role service_role");
  let prefID=500;
  async function setAnnouncement(value){
    if(announcementMigration){
      const current=await call("renfo_guild_announcement_preference",b,"read",{guildId:g});
      const result=await call("renfo_guild_announcement_preference",b,value?"enable":"disable",{guildId:g,requestId:uid(prefID++),revision:current.revision,membershipEpoch:current.membershipEpoch});
      expect(result.enabled).toBe(value);
    }else await db.query("insert into renfo_guilds_private.announcement_preferences values($1,$2,$3) on conflict(guild_id,user_id) do update set enabled=excluded.enabled",[g,b,value]);
  }
  await setAnnouncement(true);
  const post=uid(410);
  await feed(a,"create",{itemId:post,requestId:uid(411),body:"Fixture announcement"});
  await feed(a,"pin",{itemId:post,requestId:uid(412),pinned:true});expect(await count()).toBe(1);
  const announcement=await claim();
  await setAnnouncement(false);
  expect(await delivery("preflight",announcement)).toEqual({eligible:false});
  await setAnnouncement(true);
  await feed(a,"pin",{itemId:post,requestId:uid(413),pinned:false});
  await feed(a,"pin",{itemId:post,requestId:uid(414),pinned:true});expect(await count()).toBe(0);
  expect(await send("friend",b,uid(306))).toEqual({ok:true,id:uid(306)});
  const revoke=await claim();
  expect(await device(null,"revoke",{installationId:installB,proof,generation:3})).toEqual({ok:true});
  expect(await delivery("preflight",revoke)).toEqual({eligible:false});
  expect(await device(b,"register",cfg)).toEqual({error:"refresh_required"});
  expect((await db.query("select owner_id,device_token,generation from renfo_notifications_private.installations where id=$1",[installB])).rows[0]).toEqual({owner_id:null,device_token:null,generation:3});
  expect(await device(c,"reserve",{installationId:installB,proof,generation:4})).toEqual({ok:true});
  expect((await device(c,"register",{...cfg,generation:5})).ok).toBe(true);
  expect(await device(b,"register",{...cfg,generation:2})).toEqual({error:"refresh_required"});
  expect(await device(null,"revoke",{installationId:installB,proof,generation:3})).toEqual({ok:true});
  expect((await db.query("select owner_id from renfo_notifications_private.installations where id=$1",[installB])).rows[0].owner_id).toBe(c);
  expect(await device(b,"reserve",{installationId:installB,proof,generation:6})).toEqual({ok:true});
  expect((await device(b,"register",{...cfg,generation:7})).ok).toBe(true);
  expect(await send("friend",b,uid(307))).toEqual({ok:true,id:uid(307)});
  const invalid=await claim();expect((await delivery("preflight",invalid)).eligible).toBe(true);
  expect(await delivery("settle",{...invalid,outcome:"invalid_token"})).toEqual({ok:true});
  expect((await db.query("select owner_id from renfo_notifications_private.installations where id=$1",[installB])).rows[0].owner_id).toBeNull();
  expect(await device(b,"reserve",{installationId:installB,proof,generation:8})).toEqual({ok:true});
  expect((await device(b,"register",{...cfg,generation:9})).ok).toBe(true);
  expect(await send("friend",b,uid(308))).toEqual({ok:true,id:uid(308)});
  const retry=await claim();expect((await delivery("preflight",retry)).eligible).toBe(true);
  expect(await delivery("settle",{...retry,outcome:"retry_throttled"})).toEqual({ok:true});
  expect((await delivery("claim")).items).toEqual([]);
  await db.query("update renfo_notifications_private.outbox set expires_at=now()-interval '1 minute' where id=$1",[retry.id]);
  await db.exec("select public.renfo_purge_notifications()");
  expect((await db.query("select count(*)::int n from renfo_notifications_private.outbox where id=$1",[retry.id])).rows[0].n).toBe(0);
  await db.exec("set role fixture_auth_admin");await db.query("delete from auth.users where id=$1",[b]);await db.exec("set role service_role");
  expect((await db.query("select count(*)::int n from renfo_notifications_private.installations where id=$1",[installB])).rows[0].n).toBe(0);
 }finally{await db.close();}
},30000);
