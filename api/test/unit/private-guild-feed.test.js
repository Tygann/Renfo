import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("feed requires membership, supports idempotent creation, pinned pagination, and blocks",async()=>{
 const db=new PGlite();
 try {
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');grant select on public.profiles to service_role;grant usage on schema auth to service_role;");
 const [a,b,c,g,g2,p,q,k]=[1,2,3,100,101,200,201,202].map(uid);
 for(const u of [a,b,c]){await db.query("insert into auth.users values($1,false)",[u]);await db.query("insert into public.profiles(id,username) values($1,'member')",[u]);}
 const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
 for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_guild_feed.sql"])await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
 await db.query("insert into renfo_guilds_private.guilds(id,owner_id,name) values($1,$2,'One'),($3,$4,'Two')",[g,a,g2,c]);
 await db.query("insert into renfo_guilds_private.members(guild_id,user_id) values($1,$2),($1,$3),($4,$5)",[g,a,b,g2,c]);
 let req=500;const call=async(actor,op,args)=>(await db.query("select public.renfo_guild_feed_command($1,$2,$3) result",[actor,op,JSON.stringify({...args,requestId:args.requestId??uid(req++)})])).rows[0].result;
 await db.exec("set role authenticated");await expect(call(a,"list",{guildId:g})).rejects.toThrow(/permission denied/);
 await db.exec("set role service_role");
 expect(await call(c,"list",{guildId:g})).toEqual({error:"unavailable"});
 expect(await call(a,"create",{guildId:g,itemId:uid(203),body:"I will kill you"})).toEqual({error:"content_rejected"});
 expect(await call(a,"create",{guildId:g,itemId:p,body:"First"})).toEqual({ok:true,id:p});
 expect(await call(a,"create",{guildId:g,itemId:p,body:"First"})).toEqual({ok:true,id:p});
 expect(await call(b,"create",{guildId:g,itemId:q,body:"Second"})).toEqual({ok:true,id:q});
 expect(await call(b,"pin",{guildId:g,itemId:p,pinned:true})).toEqual({error:"unavailable"});
 expect(await call(a,"pin",{guildId:g,itemId:p,pinned:true})).toEqual({ok:true,id:p});
 expect((await call(b,"list",{guildId:g})).items.map(x=>x.id)).toEqual([p,q]);
 expect(await call(b,"comment",{guildId:g,itemId:k,postId:p,body:"Reply"})).toEqual({ok:true,id:k});
 expect((await call(a,"comments",{guildId:g,postId:p})).items).toHaveLength(1);
 expect(await call(c,"comments",{guildId:g2,postId:p})).toEqual({error:"unavailable"});
 expect(await call(b,"edit",{guildId:g,itemId:p,body:"No",revision:1})).toEqual({error:"unavailable"});
 expect(await call(a,"edit",{guildId:g,itemId:p,body:"Edited",revision:2})).toEqual({ok:true,id:p});
 expect(await call(a,"edit",{guildId:g,itemId:p,body:"Stale",revision:2})).toEqual({error:"refresh_required"});
 const receipt=(await db.query("select args from renfo_guilds_private.receipts where op='feed:create' limit 1")).rows[0].args;
 expect(Object.keys(receipt)).toEqual(["digest"]);expect(receipt.digest).toHaveLength(64);
 await db.exec("reset role");await db.query("update public.profiles set role='admin' where id=$1",[c]);await db.exec("set role service_role");
 const report=async(actor,op,args)=>(await db.query("select public.renfo_guild_report_command($1,$2,$3) r",[actor,op,JSON.stringify(args)])).rows[0].r;
 expect(await report(b,"report",{guildId:g,kind:"post",targetId:p,requestId:uid(301),reason:"objectionable"})).toEqual({ok:true,id:uid(301)});
 expect(await call(a,"edit",{guildId:g,itemId:p,body:"Updated",revision:3})).toEqual({ok:true,id:p});
 expect((await report(c,"list",{})).items[0]).toMatchObject({id:uid(301),kind:"post",content:"Edited"});
  await db.query("insert into renfo_friends_private.blocks(actor,target) values($1,$2)",[a,b]);
 expect((await call(a,"list",{guildId:g})).items.map(x=>x.id)).toEqual([p]);
 expect((await call(a,"comments",{guildId:g,postId:p})).items).toHaveLength(0);
 }finally{await db.close();}
},30000);
