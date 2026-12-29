import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("private moderation validates membership and application admin, filters severe threats, and resolves abuse",async()=>{
 const db=new PGlite();
 try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');grant select on public.profiles to service_role;grant usage on schema auth to service_role;");
 const [a,b,c,admin,g]=[1,2,3,4,100].map(uid);
 for(const u of [a,b,c,admin]){await db.query("insert into auth.users values($1,false)",[u]);await db.query("insert into public.profiles(id,username,role) values($1,'member',$2)",[u,u===admin?"admin":"user"]);}
 const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
 for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql"])await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
 await db.query("insert into renfo_guilds_private.guilds(id,owner_id,name) values($1,$2,'One')",[g,a]);
 await db.query("insert into renfo_guilds_private.members(guild_id,user_id) values($1,$2),($1,$3)",[g,a,b]);
 await db.exec("set role authenticated"); await expect(db.query("select public.renfo_guild_report_command($1,'list','{}')",[admin])).rejects.toThrow(/permission denied/);
 await db.exec("set role service_role");
 const call=async(actor,op,args)=>(await db.query("select public.renfo_guild_report_command($1,$2,$3) r",[actor,op,JSON.stringify(args)])).rows[0].r;
 expect((await db.query("select renfo_guilds_private.safe_content('I will kill you') ok")).rows[0].ok).toBe(false);
 expect((await db.query("select renfo_guilds_private.safe_content('Renaissance camp meetup') ok")).rows[0].ok).toBe(true);
 const data={guildId:g,kind:"member",targetId:b,requestId:uid(200),reason:"harassment"};
 expect(await call(c,"report",data)).toEqual({error:"unavailable"});
 expect(await call(a,"report",data)).toEqual({ok:true,id:uid(200)});
 expect(await call(a,"report",{...data,requestId:uid(201)})).toEqual({ok:true,id:uid(200)});
 expect(await call(b,"list",{})).toEqual({error:"not_authorized"});
 expect((await call(admin,"list",{})).items).toMatchObject([{id:uid(200),kind:"member",reason:"harassment"}]);
 expect(await call(b,"resolve",{reportId:uid(200),action:"remove"})).toEqual({error:"not_authorized"});
 expect(await call(admin,"resolve",{reportId:uid(200),action:"remove"})).toEqual({ok:true,id:uid(200)});
 expect(await call(admin,"resolve",{reportId:uid(200),action:"remove"})).toEqual({ok:true,id:uid(200)});
 expect((await db.query("select count(*) n from renfo_guilds_private.members where user_id=$1",[b])).rows[0].n).toBe(0);
 expect(await call(a,"report",data)).toEqual({ok:true,id:uid(200)});
 expect(await call(a,"report",{...data,requestId:uid(201)})).toEqual({ok:true,id:uid(200)});
 expect(await call(admin,"list",{})).toEqual({items:[]});
 }finally{await db.close();}
},30000);
