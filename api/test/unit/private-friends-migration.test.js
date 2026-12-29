import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
const [alice,bob,outsider]=[1,2,3].map(n=>`00000000-0000-4000-8000-00000000000${n}`);
const id = n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;

test("friendship requires mutual acceptance, exact lookup, protects email, blocks both directions and deduplicates mutations",async()=>{
  const db=new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key);
    insert into auth.users values ('${alice}'),('${bob}'),('${outsider}');
    create table public.profiles(id uuid primary key references auth.users(id),username text,email text);
    insert into public.profiles values ('${alice}','Alice','private-alice@example.invalid'),('${bob}','Bob','private-bob@example.invalid'),('${outsider}','Outsider','private-other@example.invalid');
    grant select on public.profiles to service_role;`);
    await db.exec(readFileSync(new URL("../../supabase/migrations/20261227071114_private_friends.sql",import.meta.url),"utf8"));
    await db.exec("insert into renfo_friends_private.pilot_accounts select id,now()+interval '1 day' from auth.users");
    const call=async(actor,op,args={})=>(await db.query("select public.renfo_friend_command($1,$2,$3) as result",[actor,op,JSON.stringify(args)])).rows[0].result;
    await db.exec("set role authenticated");
    await expect(call(alice,"list")).rejects.toThrow(/permission denied/);
    await expect(db.exec("select * from renfo_friends_private.edges")).rejects.toThrow(/permission denied/);
    await db.exec("set role service_role");
    expect(await call(alice,"lookup",{username:"Bo"})).toEqual({error:"unavailable"});
    expect(await call(alice,"lookup",{username:"private-bob@example.invalid"})).toEqual({error:"unavailable"});
    const found=await call(alice,"lookup",{username:" bob "});
    expect(found).toEqual({candidate:{id:bob,username:"Bob",status:"none"}});
    expect(await call(alice,"accept",{targetId:bob,requestId:id(10)})).toEqual({error:"unavailable"});
    expect(await call(alice,"block",{targetId:outsider,requestId:id(9)})).toEqual({error:"unavailable"});
    await db.exec("reset role"); await db.query("update public.profiles set username='Bob Renamed' where id=$1",[bob]); await db.query("update public.profiles set username='Bob' where id=$1",[outsider]); await db.exec("set role service_role");
    expect(await call(alice,"request",{username:"Bob",targetId:bob,requestId:id(8)})).toEqual({error:"refresh_required"});
    await db.exec("reset role"); await db.query("update public.profiles set username='Outsider' where id=$1",[outsider]); await db.query("update public.profiles set username='Bob' where id=$1",[bob]); await db.exec("set role service_role");
    expect((await call(alice,"request",{username:"Bob",targetId:bob,requestId:id(11)})).people).toEqual([{id:bob,username:"Bob",status:"outgoing"}]);
    expect((await call(bob,"list")).people[0].status).toBe("incoming");
    expect((await call(bob,"request",{username:"Alice",targetId:alice,requestId:id(12)})).people[0].status).toBe("incoming");
    expect(await call(alice,"accept",{targetId:bob,requestId:id(13)})).toEqual({error:"unavailable"});
    expect((await call(bob,"accept",{targetId:alice,requestId:id(14)})).people[0].status).toBe("friend");
    expect((await call(alice,"list")).people[0].status).toBe("friend");
    expect((await call(outsider,"list")).people).toEqual([]);
    expect((await call(outsider,"remove",{targetId:alice,requestId:id(15)})).people).toEqual([]);
    await db.exec("reset role"); await db.query("update public.profiles set username='private-bob@example.invalid' where id=$1",[bob]); await db.exec("set role service_role");
    expect(JSON.stringify(await call(alice,"list"))).not.toContain("private-bob@example.invalid");
    expect((await call(alice,"block",{targetId:bob,requestId:id(16)})).blocked[0]).toEqual({id:bob,username:"Renfo member",status:"blocked"});
    await db.exec("reset role"); await db.query("update public.profiles set username='Bob' where id=$1",[bob]); await db.exec("set role service_role");
    expect((await call(bob,"list")).people).toEqual([]);
    expect(await call(bob,"lookup",{username:"Alice"})).toEqual({error:"unavailable"});
    expect(await call(bob,"request",{username:"Alice",targetId:alice,requestId:id(17)})).toEqual({error:"unavailable"});
    expect((await call(alice,"unblock",{targetId:bob,requestId:id(18)})).people).toEqual([]);
    expect((await call(alice,"request",{username:"Bob",targetId:bob,requestId:id(11)})).people).toEqual([]); // retry cannot recreate revoked relationship
    expect((await call(alice,"request",{username:"Bob",targetId:bob,requestId:id(19)})).people[0].status).toBe("outgoing");
    expect((await call(bob,"decline",{targetId:alice,requestId:id(20)})).people).toEqual([]);
    expect((await call(alice,"request",{username:"Bob",targetId:bob,requestId:id(21)})).people[0].status).toBe("outgoing");
    expect((await call(alice,"cancel",{targetId:bob,requestId:id(22)})).people).toEqual([]);
    expect(JSON.stringify(await call(alice,"list"))).not.toMatch(/email|location|latitude|longitude|token/);
    for(let i=0;i<22;i++) await call(outsider,"lookup",{username:"nonexistent"});
    expect(await call(outsider,"lookup",{username:"Alice"})).toEqual({error:"try_later"});
    expect((await call(outsider,"block",{username:"Alice",targetId:alice,requestId:id(23)})).blocked[0].status).toBe("blocked");
  } finally {await db.close();}
}, 15000);
