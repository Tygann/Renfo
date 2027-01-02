import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("announcement preference is off by default, member-only, idempotent and fenced by immediate opt-out",async()=>{
 const db=new PGlite();
 try{
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');grant select on public.profiles to service_role;grant usage on schema auth to service_role;");
  const [a,b,c,g]=[1,2,3,100].map(uid);
  for(const u of [a,b,c]){await db.query("insert into auth.users values($1,false)",[u]);await db.query("insert into public.profiles(id,username) values($1,'member')",[u]);}
  const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
  for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_announcement_preferences.sql"])await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
  await db.query("insert into renfo_guilds_private.guilds(id,owner_id,name) values($1,$2,'One')",[g,a]);
  await db.query("insert into renfo_guilds_private.members(guild_id,user_id) values($1,$2),($1,$3)",[g,a,b]);
  const call=async(actor,op,args={})=>(await db.query("select public.renfo_guild_announcement_preference($1,$2,$3) result",[actor,op,JSON.stringify({guildId:g,...args})])).rows[0].result;
  await db.exec("set role authenticated");await expect(call(a,"read")).rejects.toThrow(/permission denied/);
  await expect(db.query("select * from renfo_guilds_private.announcement_preferences")).rejects.toThrow(/permission denied/);
  await db.exec("set role service_role");
  const aInitial=await call(a,"read"),bInitial=await call(b,"read");
  expect(aInitial).toMatchObject({enabled:false,revision:0});expect(bInitial).toMatchObject({enabled:false,revision:0});
  expect(await call(c,"enable",{revision:0,requestId:uid(50)})).toEqual({error:"unavailable"});
  const enable={revision:0,requestId:uid(51),membershipEpoch:bInitial.membershipEpoch};
  expect(await call(b,"enable",enable)).toMatchObject({enabled:true,revision:1});
  expect(await call(b,"enable",enable)).toMatchObject({enabled:true,revision:1});
  expect(await call(a,"read")).toMatchObject({enabled:false,revision:0});
  expect(await call(a,"disable",{requestId:uid(52)})).toMatchObject({enabled:false,revision:1});
  expect(await call(a,"enable",{revision:0,requestId:uid(53),membershipEpoch:aInitial.membershipEpoch})).toEqual({error:"refresh_required"});
  const disable={requestId:uid(54)};
  expect(await call(b,"disable",disable)).toMatchObject({enabled:false,revision:2});
  expect(await call(b,"disable",disable)).toMatchObject({enabled:false,revision:2});
  expect(await call(b,"enable",enable)).toEqual({error:"refresh_required"});
  expect(await call(b,"enable",{revision:2,requestId:uid(55),membershipEpoch:bInitial.membershipEpoch})).toMatchObject({enabled:true,revision:3});
  await db.query("delete from renfo_guilds_private.members where guild_id=$1 and user_id=$2",[g,b]);
  expect(await call(b,"read")).toEqual({error:"unavailable"});
  await db.query("insert into renfo_guilds_private.members(guild_id,user_id) values($1,$2)",[g,b]);
  expect(await call(b,"read")).toMatchObject({enabled:false,revision:0});
  expect(await call(b,"enable",enable)).toEqual({error:"refresh_required"});
 }finally{await db.close();}
},30000);
