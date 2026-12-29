import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect,test } from "vitest";
const [alice,bob,outsider,group,request1,request2]=[1,2,3,4,5,6].map(n=>`00000000-0000-4000-8000-00000000000${n}`);
test("pilot is empty by default; only enrolled counterpart can be found and revocation cascades across both scopes",async()=>{
 const db=new PGlite();
 try {
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);
    insert into auth.users values ('${alice}'),('${bob}'),('${outsider}');
    create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text);
    insert into public.profiles values ('${alice}','Alice'),('${bob}','Bob'),('${outsider}','Outsider');grant select on public.profiles to service_role;`);
  for(const file of ["20261227071114_private_friends.sql","20261227072458_private_meetup_sharing.sql"])await db.exec(readFileSync(new URL(`../../supabase/migrations/${file}`,import.meta.url),"utf8"));
  const friend=async(actor,op,args={})=>(await db.query("select public.renfo_friend_command($1,$2,$3) as r",[actor,op,JSON.stringify(args)])).rows[0].r;
  const meetup=async(actor,op,args={})=>(await db.query("select public.renfo_meetup_command($1,$2,$3) as r",[actor,op,JSON.stringify(args)])).rows[0].r;
  await db.exec("set role authenticated");await expect(db.exec("select * from renfo_friends_private.pilot_accounts")).rejects.toThrow(/permission denied/);
  await db.exec("set role service_role");expect(await friend(alice,"availability")).toEqual({enabled:false});expect(await friend(alice,"list")).toEqual({error:"pilot_unavailable"});expect(await meetup(alice,"create",{groupId:group,name:"Faire"})).toEqual({error:"pilot_unavailable"});
  await db.query("insert into renfo_friends_private.pilot_accounts values ($1,now()+interval '1 day'),($2,now()+interval '1 day')",[alice,bob]);
  expect(await friend(alice,"availability")).toEqual({enabled:true});
  expect(await friend(alice,"lookup",{username:"Outsider"})).toEqual({error:"unavailable"});
  expect(await friend(alice,"request",{username:"Outsider",targetId:outsider,requestId:request1})).toEqual({error:"unavailable"});
  expect(await friend(outsider,"lookup",{username:"Alice"})).toEqual({error:"pilot_unavailable"});
  expect((await friend(alice,"request",{username:"Bob",targetId:bob,requestId:request1})).people[0].status).toBe("outgoing");
  expect((await friend(bob,"accept",{targetId:alice,requestId:request2})).people[0].status).toBe("friend");
  await meetup(alice,"create",{groupId:group,name:"Faire"});
  await meetup(alice,"invite",{groupId:group,targetId:bob,digest:"a".repeat(64)});
  expect((await meetup(bob,"list")).invitations).toHaveLength(1);
  await db.query("delete from renfo_friends_private.pilot_accounts where user_id=$1",[alice]);
  expect(await friend(alice,"availability")).toEqual({enabled:false});
  expect((await friend(bob,"list")).people).toEqual([]);expect((await meetup(bob,"list")).invitations).toEqual([]);
  expect((await db.query("select count(*)::int as n from renfo_meetups_private.groups")).rows[0].n).toBe(0);
  await db.query("update renfo_friends_private.pilot_accounts set expires_at=now()-interval '1 second' where user_id=$1",[bob]);expect(await friend(bob,"availability")).toEqual({enabled:false});
  await db.exec("select public.renfo_purge_friend_receipts()");expect((await db.query("select count(*)::int as n from renfo_friends_private.pilot_accounts")).rows[0].n).toBe(0);
 }finally{await db.close();}
},15000);
