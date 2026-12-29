import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("Guilds are private, consent based, bounded, role-safe, and survive owner deletion",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text not null default 'user');grant select on public.profiles to service_role;grant usage on schema auth to service_role;`);
  for(let i=1;i<=5;i++){await db.query("insert into auth.users values($1,$2)",[uid(i),i===5]);await db.query("insert into public.profiles(id,username) values($1,$2)",[uid(i),"Member"+i]);}
  const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
  for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql"])await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
  const call=async(a,o,x={})=>(await db.query("select public.renfo_guild_command($1,$2,$3) result",[a,o,JSON.stringify(x)])).rows[0].result;
  const friend=async(a,o,x)=>(await db.query("select public.renfo_friend_command($1,$2,$3) result",[a,o,JSON.stringify(x)])).rows[0].result;
  const [a,b,c,d,anon]=[1,2,3,4,5].map(uid), g=uid(100),g2=uid(101);let n=200;
  const mutate=(who,op,args)=>call(who,op,{requestId:uid(n++),...args});
  await db.exec("set role authenticated");
  await expect(call(a,"list")).rejects.toThrow(/permission denied/);
  await expect(db.exec("select * from renfo_guilds_private.guilds")).rejects.toThrow(/permission denied/);
  await db.exec("set role service_role");
  expect(await call(anon,"list")).toEqual({error:"not_signed_in"});
  expect(await call(a,"create",{requestId:uid(99),name:"I will kill you",description:""})).toEqual({error:"content_rejected"});
  expect(await call(a,"create",{requestId:g,name:"Guild",description:"Travelers"})).toEqual({ok:true,guildId:g});
  expect(await call(a,"create",{requestId:g,name:"Guild",description:"Travelers"})).toEqual({ok:true,guildId:g});
  expect((await call(a,"list")).guilds).toHaveLength(1);
  expect(await call(d,"detail",{guildId:g})).toEqual({error:"unavailable"});
  expect(await mutate(a,"invite",{guildId:g,targetId:b})).toEqual({error:"unavailable"});
  for(const [i,x] of [b,c].entries()){await friend(a,"request",{username:"Member"+(i+2),targetId:x,requestId:uid(120+i)});await friend(x,"accept",{targetId:a,requestId:uid(130+i)});}
  const token=uid(910);
  expect(await mutate(a,"create_link",{guildId:g,token:"00000000-0000-0000-0000-000000000000"})).toEqual({error:"invalid_request"});
  expect(await mutate(a,"create_link",{guildId:g,token})).toEqual({ok:true,guildId:g});
  expect((await call(d,"preview_link",{token})).invite.id).toBe(g);
  expect(await call(d,"detail",{guildId:g})).toEqual({error:"unavailable"});
  expect(await mutate(d,"accept_link",{guildId:g,token})).toEqual({ok:true,guildId:g});
  expect(await mutate(c,"accept_link",{guildId:g,token})).toEqual({error:"unavailable"});
  expect(await mutate(a,"create_link",{guildId:g,token})).toEqual({error:"refresh_required"});
  expect(await mutate(d,"leave",{guildId:g})).toEqual({ok:true,guildId:g});
  expect(await mutate(a,"invite",{guildId:g,targetId:b})).toEqual({ok:true,guildId:g});
  expect((await call(b,"list")).invites).toHaveLength(1);
  expect(await call(b,"detail",{guildId:g})).toEqual({error:"unavailable"});
  expect(await mutate(d,"accept",{guildId:g})).toEqual({error:"unavailable"});
  expect(await mutate(b,"accept",{guildId:g})).toEqual({ok:true,guildId:g});
  expect(await mutate(b,"promote",{guildId:g,targetId:b})).toEqual({error:"unavailable"});
  expect(await mutate(a,"leave",{guildId:g})).toEqual({error:"ownership_required"});
  expect(await mutate(a,"promote",{guildId:g,targetId:b})).toEqual({ok:true,guildId:g});
  // Revoking management authority invalidates both direct and bearer invites.
  await friend(b,"request",{username:"Member4",targetId:d,requestId:uid(141)});
  await friend(d,"accept",{targetId:b,requestId:uid(142)});
  expect(await mutate(b,"invite",{guildId:g,targetId:d})).toEqual({ok:true,guildId:g});
  const demotedCode=uid(911);
  expect(await mutate(b,"create_link",{guildId:g,token:demotedCode})).toEqual({ok:true,guildId:g});
  expect((await call(d,"preview_link",{token:demotedCode})).invite.id).toBe(g);
  expect(await mutate(a,"demote",{guildId:g,targetId:b})).toEqual({ok:true,guildId:g});
  expect((await call(d,"list")).invites).toHaveLength(0);
  expect(await call(d,"preview_link",{token:demotedCode})).toEqual({error:"unavailable"});
  expect(await mutate(d,"accept",{guildId:g})).toEqual({error:"unavailable"});
  expect(await mutate(d,"accept_link",{guildId:g,token:demotedCode})).toEqual({error:"unavailable"});
  expect(await mutate(a,"promote",{guildId:g,targetId:b})).toEqual({ok:true,guildId:g});
  expect(await mutate(a,"invite",{guildId:g,targetId:c})).toEqual({ok:true,guildId:g});
  expect(await mutate(c,"decline",{guildId:g})).toEqual({ok:true,guildId:g});
  expect(await mutate(c,"accept",{guildId:g})).toEqual({error:"unavailable"});
  expect(await mutate(a,"invite",{guildId:g,targetId:c})).toEqual({ok:true,guildId:g});
  const overlapCode=uid(913);
  expect(await mutate(a,"create_link",{guildId:g,token:overlapCode})).toEqual({ok:true,guildId:g});
  expect(await mutate(c,"accept_link",{guildId:g,token:overlapCode})).toEqual({ok:true,guildId:g});
  expect((await call(c,"list")).invites).toHaveLength(0);
  expect(await mutate(c,"leave",{guildId:g})).toEqual({ok:true,guildId:g});
  expect(await mutate(a,"invite",{guildId:g,targetId:c})).toEqual({ok:true,guildId:g});
  await friend(c,"block",{targetId:a,requestId:uid(140)});
  expect((await call(c,"list")).invites).toHaveLength(0);
  expect(await mutate(c,"accept",{guildId:g})).toEqual({error:"unavailable"});
  expect(await call(b,"create",{requestId:g2,name:"Other",description:""})).toEqual({ok:true,guildId:g2});
  expect((await call(b,"list")).guilds).toHaveLength(2);
  // Existing friendship and live direct consent are revoked through the
  // exact global block table and accepted-edge deletion triggers.
  const people=async(actor,op,args={})=>(await db.query("select public.renfo_people_command($1,$2,$3) result",[actor,op,JSON.stringify(args)])).rows[0].result;
  const memberOf=(result,id)=>result.members.find(x=>x.id===id);
  const before=memberOf(await people(a,"state"),b);
  const granted=memberOf(await people(a,"start",{targetId:b,revision:before.revision}),b);
  await people(a,"location",{targetId:b,revision:granted.revision,latitude:30.123,longitude:-97.123,ageMs:0});
  expect(memberOf(await people(b,"state"),a).location).toMatchObject({latitude:30.123,longitude:-97.123});
  expect(await mutate(d,"block_member",{guildId:g,targetId:b})).toEqual({error:"unavailable"});
  expect(await mutate(a,"block_member",{guildId:g,targetId:a})).toEqual({error:"unavailable"});
  const blockRequest={guildId:g,targetId:b,requestId:uid(920)};
  expect(await call(a,"block_member",blockRequest)).toEqual({ok:true,guildId:g});
  expect(await call(a,"block_member",blockRequest)).toEqual({ok:true,guildId:g});
  expect(memberOf(await people(b,"state"),a)).toBeUndefined();
  expect((await db.query("select count(*)::int n from renfo_people_private.grants where (sharer=$1 and recipient=$2) or (sharer=$2 and recipient=$1)",[a,b])).rows[0].n).toBe(0);
  await friend(a,"unblock",{targetId:b,requestId:uid(144)});
  expect(memberOf(await people(b,"state"),a)).toBeUndefined();
  await friend(a,"request",{username:"Member2",targetId:b,requestId:uid(145)});
  await friend(b,"accept",{targetId:a,requestId:uid(146)});
  expect(memberOf(await people(b,"state"),a).location).toBeNull();
  expect(await people(a,"start",{targetId:b,revision:granted.revision})).toEqual({error:"refresh_required"});
  expect(await mutate(a,"transfer",{guildId:g,targetId:b})).toEqual({ok:true,guildId:g});
  expect(await mutate(a,"leave",{guildId:g})).toEqual({ok:true,guildId:g});
  expect(await call(a,"detail",{guildId:g})).toEqual({error:"unavailable"});
  await db.exec("reset role");await db.query("delete from auth.users where id=$1",[b]);
  expect((await db.query("select count(*)::int n from renfo_guilds_private.members where user_id=$1",[b])).rows[0].n).toBe(0);
  expect((await db.query("select owner_id from renfo_guilds_private.guilds where id=$1",[g])).rows[0].owner_id).toBeNull();
  await db.exec("set role service_role");
  await db.query("select public.renfo_purge_friend_receipts()");
  expect((await db.query("select count(*)::int n from renfo_guilds_private.guilds where id=$1",[g])).rows[0].n).toBe(0);

  // Owner recovery must not force disclosure of blocked members or require
  // an impossible blocked-identity transfer. Explicit relinquishment is safe.
  const recovery=uid(102), recoveryCode=uid(912);
  expect(await call(d,"create",{requestId:recovery,name:"Recovery",description:""})).toEqual({ok:true,guildId:recovery});
  expect(await mutate(d,"create_link",{guildId:recovery,token:recoveryCode})).toEqual({ok:true,guildId:recovery});
  expect(await mutate(c,"accept_link",{guildId:recovery,token:recoveryCode})).toEqual({ok:true,guildId:recovery});
  expect(await mutate(d,"block_member",{guildId:recovery,targetId:c})).toEqual({ok:true,guildId:recovery});
  expect((await call(d,"detail",{guildId:recovery})).members.map(x=>x.id)).toEqual([d]);
  expect(await mutate(d,"resign",{guildId:recovery})).toEqual({ok:true,guildId:recovery});
  expect((await call(c,"detail",{guildId:recovery})).canClaim).toBe(true);
  expect(await mutate(c,"claim",{guildId:recovery})).toEqual({ok:true,guildId:recovery});
  expect(await mutate(c,"resign",{guildId:recovery})).toEqual({ok:true,guildId:recovery});
  expect(await call(c,"detail",{guildId:recovery})).toEqual({error:"unavailable"});

  // Simulate legitimate existing large guilds and multi-guild membership
  // without creating real accounts or exhausting normal anti-abuse quotas.
  await db.exec("reset role");
  await db.exec(`insert into auth.users(id)
      select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1000,1104) n;
    insert into public.profiles(id,username) select id,'Fixture'||row_number() over(order by id) from auth.users where id>='00000000-0000-4000-8000-000000001000';
    insert into renfo_guilds_private.guilds(id,owner_id,name)
      select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid,'${a}','Guild '||n from generate_series(2000,2024) n;
    insert into renfo_guilds_private.members(guild_id,user_id)
      select id,'${a}' from renfo_guilds_private.guilds where id>='00000000-0000-4000-8000-000000002000';
    insert into renfo_guilds_private.members(guild_id,user_id)
      select '${uid(2000)}',id from auth.users where id>='00000000-0000-4000-8000-000000001000';`);
  await db.exec("set role service_role");
  const first=await call(a,"list"), second=await call(a,"list",{after:first.guilds.at(-1).id});
  expect([first.guilds.length,first.hasMoreGuilds,second.guilds.length,second.hasMoreGuilds]).toEqual([20,true,5,false]);
  const firstMembers=await call(a,"detail",{guildId:uid(2000)});
  const secondMembers=await call(a,"detail",{guildId:uid(2000),after:firstMembers.members.at(-1).id});
  const thirdMembers=await call(a,"detail",{guildId:uid(2000),after:secondMembers.members.at(-1).id});
  expect([firstMembers.members.length,firstMembers.hasMoreMembers,secondMembers.members.length,secondMembers.hasMoreMembers,thirdMembers.members.length,thirdMembers.hasMoreMembers]).toEqual([50,true,50,true,6,false]);
  expect(new Set([...firstMembers.members,...secondMembers.members,...thirdMembers.members].map(x=>x.id)).size).toBe(106);

 }finally{await db.close();}
},30000);
