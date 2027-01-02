import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
test("guild event RSVP is private, single per member, and cancellation is retained in feed",async()=>{
 const db=new PGlite();
 try {
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');create table public.festivals(id integer primary key,name text,is_published boolean);insert into public.festivals values(42,'Fixture Faire',true),(43,'Other Faire',true),(44,'Private Faire',false);grant select on public.profiles,public.festivals to service_role;grant usage on schema auth to service_role;");
 const [a,b,c,g,g2,e]=[1,2,3,100,101,200].map(uid);
 for(const u of [a,b,c]){await db.query("insert into auth.users values($1,false)",[u]);await db.query("insert into public.profiles(id,username) values($1,'member')",[u]);}
 const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
 for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_guild_feed.sql","_private_guild_events.sql","_guild_event_coordination.sql"])await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
 await db.query("insert into renfo_guilds_private.guilds(id,owner_id,name) values($1,$2,'One'),($3,$4,'Two')",[g,a,g2,c]);
 await db.query("insert into renfo_guilds_private.members(guild_id,user_id) values($1,$2),($1,$3),($4,$5)",[g,a,b,g2,c]);
 let req=500;const call=async(actor,op,args)=>(await db.query("select public.renfo_guild_event_command($1,$2,$3) result",[actor,op,JSON.stringify({...args,requestId:args.requestId??uid(req++)})])).rows[0].result;
 const details={guildId:g,itemId:e,title:"Gathering",festivalId:42,startsAt:new Date(Date.now()+86400000).toISOString(),endsAt:new Date(Date.now()+90000000).toISOString(),timezone:"America/Chicago",meetingSpot:"Camp pavilion"};
 await db.exec("set role authenticated");await expect(call(a,"list",{guildId:g})).rejects.toThrow(/permission denied/);
 await db.exec("set role service_role");
 expect(await call(c,"create",details)).toEqual({error:"unavailable"});
 expect(await call(a,"create",{...details,timezone:"invalid"})).toEqual({error:"invalid_request"});
 expect(await call(a,"create",details)).toEqual({ok:true,id:e});
 const overnight={...details,itemId:uid(201),festivalId:43,startsAt:new Date(Date.now()+2*86400000+22*3600000).toISOString(),endsAt:new Date(Date.now()+3*86400000+4*3600000).toISOString(),timezone:"America/Los_Angeles"};
 expect(await call(a,"create",overnight)).toEqual({ok:true,id:uid(201)});
 expect(await call(a,"create",{...overnight,itemId:uid(202),festivalId:44})).toEqual({error:"invalid_request"});
 expect((await call(b,"list",{guildId:g})).items).toMatchObject([{id:e,festivalId:42,festivalName:"Fixture Faire",timezone:"America/Chicago"},{id:uid(201),festivalId:43,festivalName:"Other Faire",timezone:"America/Los_Angeles"}]);
 const receipts=(await db.query("select args from renfo_guilds_private.receipts where op='event:create'")).rows;
 expect(receipts.every(r=>Object.keys(r.args).join() === "digest" && r.args.digest.length===64)).toBe(true);

 expect(await call(b,"rsvp",{guildId:g,itemId:e,response:"going"})).toEqual({ok:true,id:e});
 expect(await call(b,"rsvp",{guildId:g,itemId:e,response:"maybe"})).toEqual({ok:true,id:e});
 expect(await call(c,"detail",{guildId:g2,itemId:e})).toEqual({error:"unavailable"});
 const result=await call(b,"detail",{guildId:g,itemId:e});
 expect(result.event.response).toBe("maybe");expect(result.event.canReport).toBe(true);expect(result.event.counts).toEqual({going:0,maybe:1,notGoing:0});
 // Existing responses and legacy clients keep identities private.
 expect(result.event.attendees).toEqual([]);expect(result.event.shareResponse).toBe(false);
 expect((await call(a,"detail",{guildId:g,itemId:e})).event.attendees).toEqual([]);
 expect(await call(b,"rsvp",{guildId:g,itemId:e,response:"maybe",shareResponse:true})).toEqual({ok:true,id:e});
 expect((await call(a,"detail",{guildId:g,itemId:e})).event.attendees).toEqual([{id:b,username:"member",response:"maybe"}]);
 expect(await call(c,"detail",{guildId:g,itemId:e})).toEqual({error:"unavailable"});
 expect(await call(b,"rsvp",{guildId:g,itemId:e,response:"maybe",shareResponse:"yes"})).toEqual({error:"invalid_request"});
 await db.query("insert into renfo_friends_private.blocks values($1,$2)",[b,a]);
 expect((await call(a,"detail",{guildId:g,itemId:e})).event.attendees).toEqual([]);
 expect(await call(b,"detail",{guildId:g,itemId:e})).toEqual({error:"unavailable"});
 await db.query("delete from renfo_friends_private.blocks where actor=$1 and target=$2",[b,a]);
 expect(await call(b,"rsvp",{guildId:g,itemId:e,response:"maybe",shareResponse:false})).toEqual({ok:true,id:e});
 expect((await call(a,"detail",{guildId:g,itemId:e})).event.attendees).toEqual([]);
 expect(await call(b,"cancel",{guildId:g,itemId:e,revision:1})).toEqual({error:"unavailable"});
 expect(await call(a,"cancel",{guildId:g,itemId:e,revision:1})).toEqual({ok:true,id:e});
 expect(await call(b,"rsvp",{guildId:g,itemId:e,response:"going"})).toEqual({error:"unavailable"});
 expect((await call(b,"detail",{guildId:g,itemId:e})).event.cancelled).toBe(true);
 const feed=(await db.query("select public.renfo_guild_feed_command($1,'list',$2) result",[b,JSON.stringify({guildId:g})])).rows[0].result;
 expect(feed.items).toEqual(expect.arrayContaining([expect.objectContaining({id:e,kind:"event"})]));
 const pastStart=new Date(Date.now()-3600000).toISOString(),futureEnd=new Date(Date.now()+3600000).toISOString();
 await db.query("update renfo_guilds_private.events set starts_at=$1,ends_at=$2 where id=$3",[pastStart,futureEnd,uid(201)]);
 expect(await call(a,"edit",{...overnight,startsAt:pastStart,endsAt:futureEnd,revision:1,meetingSpot:"New camp spot"})).toEqual({ok:true,id:uid(201)});
 expect((await call(b,"detail",{guildId:g,itemId:uid(201)})).event.meetingSpot).toBe("New camp spot");
 expect((await call(b,"detail",{guildId:g,itemId:uid(201)})).event.meetingPoint).toBeNull();
 expect(await call(a,"edit",{...overnight,startsAt:pastStart,endsAt:futureEnd,revision:2,meetingSpot:"New camp spot",meetingPoint:{latitude:91,longitude:0}})).toEqual({error:"invalid_request"});
 expect(await call(a,"edit",{...overnight,startsAt:pastStart,endsAt:futureEnd,revision:2,meetingSpot:"New camp spot",meetingPoint:{latitude:30.123456,longitude:-97.123456}})).toEqual({ok:true,id:uid(201)});
 expect((await call(b,"detail",{guildId:g,itemId:uid(201)})).event.meetingPoint).toEqual({latitude:30.12346,longitude:-97.12346});
 // Old clients omitting both optional map fields preserve the selected point.
 expect(await call(a,"edit",{...overnight,startsAt:pastStart,endsAt:futureEnd,revision:3,meetingSpot:"New camp spot"})).toEqual({ok:true,id:uid(201)});
 expect((await call(b,"detail",{guildId:g,itemId:uid(201)})).event.meetingPoint).toEqual({latitude:30.12346,longitude:-97.12346});
 expect(await call(a,"edit",{...overnight,startsAt:pastStart,endsAt:futureEnd,revision:4,meetingSpot:"New camp spot",clearMeetingPoint:true})).toEqual({ok:true,id:uid(201)});
 expect((await call(b,"detail",{guildId:g,itemId:uid(201)})).event.meetingPoint).toBeNull();

 await db.query("update public.profiles set role='admin' where id=$1",[c]).catch(async()=>{await db.exec("reset role");await db.query("update public.profiles set role='admin' where id=$1",[c]);await db.exec("set role service_role");});
 const report=async(actor,op,args)=>(await db.query("select public.renfo_guild_report_command($1,$2,$3) r",[actor,op,JSON.stringify(args)])).rows[0].r;
 expect(await report(b,"report",{guildId:g,kind:"event",targetId:uid(201),requestId:uid(301),reason:"objectionable"})).toEqual({ok:true,id:uid(301)});
 expect(await call(a,"edit",{...overnight,startsAt:pastStart,endsAt:futureEnd,revision:5,meetingSpot:"Updated camp spot"})).toEqual({ok:true,id:uid(201)});
 expect((await report(c,"list",{})).items[0]).toMatchObject({kind:"event",content:"Gathering\nMeeting spot: New camp spot"});
 expect(await report(c,"resolve",{reportId:uid(301),action:"remove"})).toEqual({ok:true,id:uid(301)});
 expect(await call(b,"detail",{guildId:g,itemId:uid(201)})).toEqual({error:"unavailable"});
 expect(await report(b,"report",{guildId:g,kind:"event",targetId:e,requestId:uid(302),reason:"objectionable"})).toEqual({ok:true,id:uid(302)});
 await db.query("delete from renfo_guilds_private.posts where id=$1",[e]);
 expect((await report(c,"list",{})).items[0]).toMatchObject({kind:"event",content:"Gathering\nMeeting spot: Camp pavilion"});
 expect(await report(c,"resolve",{reportId:uid(302),action:"remove"})).toEqual({ok:true,id:uid(302)});
 }finally{await db.close();}
},30000);
