import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect,test } from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("private messaging respects relationship lifecycle, membership, read state, moderation and bounded pages",async()=>{
  const db=new PGlite();
  try {
    await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create role fixture_auth_admin;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');grant select on public.profiles to service_role;grant usage on schema auth to service_role,fixture_auth_admin;grant select,delete on auth.users to fixture_auth_admin;");
    const [a,b,c,d,anonymous,g,m1,m2,m3]=[1,2,3,4,5,100,101,102,103].map(uid);
    for(const [i,u] of [a,b,c,d,anonymous].entries()){
      await db.query("insert into auth.users values($1,$2)",[u,u===anonymous]);
      await db.query("insert into public.profiles(id,username,role) values($1,$2,$3)",[u,"Fixture"+i,u===d?"admin":"user"]);
    }
    const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
    for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_social_messages.sql"])
      await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
    const call=async(actor,op,args={})=>(await db.query("select public.renfo_message_command($1,$2,$3) r",[actor,op,JSON.stringify(args)])).rows[0].r;
    const friend=(actor,op,args={})=>call(actor,op,{kind:"friend",targetId:actor===a?b:a,...args});
    const guild=(actor,op,args={})=>call(actor,op,{kind:"guild",targetId:g,...args});
    const relation=async(actor,op,args)=>(await db.query("select public.renfo_friend_command($1,$2,$3) r",[actor,op,JSON.stringify(args)])).rows[0].r;
    await db.query("insert into renfo_guilds_private.guilds(id,owner_id,name) values($1,$2,'Fixture Guild')",[g,a]);
    await db.query("insert into renfo_guilds_private.members(guild_id,user_id) values($1,$2),($1,$3)",[g,a,b]);
    for(const role of ["authenticated","anon"]){
      await db.exec("set role "+role);
      await expect(call(a,"inbox")).rejects.toThrow(/permission denied/);
      await expect(db.exec("select * from renfo_messages_private.messages")).rejects.toThrow(/permission denied/);
    }
    await db.exec("set role service_role");
    expect(await call(anonymous,"inbox")).toEqual({error:"not_signed_in"});
    expect(await friend(a,"send",{messageId:m1,body:"not accepted"})).toEqual({error:"unavailable"});
    await relation(a,"request",{targetId:b,username:"Fixture1",requestId:uid(301)});
    expect(await friend(a,"send",{messageId:m1,body:"pending"})).toEqual({error:"unavailable"});
    await relation(b,"accept",{targetId:a,requestId:uid(302)});
    expect(await friend(a,"list")).toEqual({items:[],hasMore:false,muted:false,unread:false});
    expect(await friend(a,"send",{messageId:m1,body:"I will kill you"})).toEqual({error:"content_rejected"});
    expect(await friend(a,"send",{messageId:m1,body:"hello"})).toEqual({ok:true,id:m1});
    expect(await friend(a,"send",{messageId:m1,body:"hello"})).toEqual({ok:true,id:m1});
    expect(await friend(a,"send",{messageId:m1,body:"different"})).toEqual({error:"refresh_required"});
    expect(await friend(c,"list")).toEqual({error:"unavailable"});
    expect((await friend(b,"list")).items).toMatchObject([{id:m1,body:"hello",mine:false}]);
    expect((await call(b,"inbox")).items).toMatchObject([{targetId:a,unread:true,muted:false}]);
    expect(await friend(b,"mute",{muted:true})).toEqual({ok:true,muted:true});
    expect(await friend(b,"read",{messageId:m1})).toEqual({ok:true,id:m1});
    expect((await call(b,"inbox")).items).toMatchObject([{unread:false,muted:true}]);
    expect((await friend(a,"list")).muted).toBe(false);
    const report=await friend(b,"report",{messageId:m1,reason:"objectionable"});
    expect(report.ok).toBe(true);
    expect(await friend(b,"report",{messageId:m1,reason:"objectionable"})).toEqual(report);
    expect(await call(b,"reports")).toEqual({error:"not_authorized"});
    expect((await call(d,"reports")).items).toMatchObject([{id:report.id,content:"hello"}]);
    expect(await call(d,"resolve",{reportId:report.id,action:"remove"})).toEqual({ok:true,id:report.id});
    expect((await friend(b,"list")).items).toEqual([]);
    expect(await friend(a,"send",{messageId:m1,body:"hello"})).toEqual({error:"refresh_required"});
    expect(await guild(c,"list")).toEqual({error:"unavailable"});
    expect(await guild(a,"send",{messageId:m2,body:"guild only"})).toEqual({ok:true,id:m2});
    expect(await friend(b,"report",{messageId:m2,reason:"spam"})).toEqual({error:"unavailable"});
    expect((await guild(b,"list")).items).toMatchObject([{id:m2,mine:false}]);
    expect(await guild(b,"mute",{muted:true})).toEqual({ok:true,muted:true});
    await db.query("delete from renfo_guilds_private.members where guild_id=$1 and user_id=$2",[g,b]);
    expect(await guild(b,"list")).toEqual({error:"unavailable"});
    await db.query("insert into renfo_guilds_private.members(guild_id,user_id,joined_at) values($1,$2,clock_timestamp())",[g,b]);
    expect((await guild(b,"list")).items).toEqual([]);
    expect((await guild(b,"list")).muted).toBe(false);
    expect(await friend(a,"send",{messageId:m3,body:"revocable"})).toEqual({ok:true,id:m3});
    const freshGuild=uid(104);
    expect(await guild(a,"send",{messageId:freshGuild,body:"Visible before block"})).toEqual({ok:true,id:freshGuild});
    expect((await guild(b,"list")).items).toMatchObject([{id:freshGuild}]);
    await relation(a,"block",{targetId:b,requestId:uid(303)});
    expect(await friend(b,"list")).toEqual({error:"unavailable"});
    expect((await db.query("select count(*)::int n from renfo_messages_private.threads where guild_id is null")).rows[0].n).toBe(0);
    expect((await guild(b,"list")).items).toEqual([]);
    expect(await relation(a,"unblock",{targetId:b,requestId:uid(304)})).toHaveProperty("people");
    await relation(a,"request",{targetId:b,username:"Fixture1",requestId:uid(305)});
    await relation(b,"accept",{targetId:a,requestId:uid(306)});
    expect((await friend(b,"list")).items).toEqual([]);
    const thread=(await db.query("select id from renfo_messages_private.threads where guild_id=$1",[g])).rows[0].id;
    for(let i=0;i<35;i++)await db.query("insert into renfo_messages_private.messages(id,thread_id,author_id,body,sent_at) values($1,$2,$3,'fixture',clock_timestamp())",[uid(400+i),thread,a]);
    const page=await guild(b,"list");
    expect([page.items.length,page.hasMore]).toEqual([30,true]);
    const last=page.items.at(-1), next=await guild(b,"list",{beforeId:last.id,beforeAt:last.sentAt});
    expect([next.items.length,next.hasMore]).toEqual([6,false]);
    expect(new Set([...page.items,...next.items].map(x=>x.id)).size).toBe(36);
    // Expired reviewed report snapshots and actor polling/spam limits.
    await db.query("update renfo_messages_private.reports set reviewed_at=now()-interval '31 days' where id=$1",[report.id]);
    await db.exec("select public.renfo_purge_messages()");
    expect((await db.query("select reported_text from renfo_messages_private.reports where id=$1",[report.id])).rows[0].reported_text).toBeNull();
    await db.query("update renfo_messages_private.quota set attempts=120,until_at=now()+interval '1 minute' where actor_id=$1 and kind='read'",[b]);
    expect(await guild(b,"list")).toEqual({error:"try_later"});
    await db.query("update renfo_messages_private.quota set attempts=30,until_at=now()+interval '1 minute' where actor_id=$1 and kind='send'",[a]);
    expect(await guild(a,"send",{messageId:uid(900),body:"Too many"})).toEqual({error:"try_later"});
    // Test auth-admin deletion, not a service-role imitation.
    await db.exec("set role fixture_auth_admin");
    await db.query("delete from auth.users where id=$1",[b]);
    await db.exec("set role service_role");
    expect(await friend(a,"list")).toEqual({error:"unavailable"});
    expect((await db.query("select count(*)::int n from renfo_messages_private.reports where reporter_id=$1",[b])).rows[0].n).toBe(0);
  } finally { await db.close(); }
},30000);
