import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;

test("attendance plans have explicit visibility, current published dates, and service-only accepted-friend access",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
   create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);
   create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');
   create table public.festivals(id bigint primary key,name text,is_published boolean,discontinued boolean,legacy_season_id uuid);
   create table public.festival_seasons(id uuid primary key,festival_id bigint references public.festivals(id),label text,start_date date,end_date date,date_status text,event_status text,timezone text,origin text);
   create table public.festival_dates(id bigint primary key,festival_id bigint references public.festivals(id),season_id uuid references public.festival_seasons(id),start_date date,end_date date,record_kind text,event_status text,event_type text);
   grant select on public.profiles,public.festivals,public.festival_seasons,public.festival_dates to service_role;grant usage on schema auth to service_role;grant select on auth.users to service_role;`);
  const [a,b,c,d,e,season,privateSeason,pastSeason]=[1,2,3,4,5,101,102,103].map(uid);
  for(const [id,name,anonymous] of [[a,"Alice",false],[b,"Bob",false],[c,"Pending",false],[d,"Hidden",false],[e,"Anon",true]]){
   await db.query("insert into auth.users values($1,$2)",[id,anonymous]);
   await db.query("insert into public.profiles(id,username) values($1,$2)",[id,name]);
  }
  const dates=(await db.query("select(current_date+10)::text s,(current_date+20)::text e,(current_date+13)::text w,(current_date+14)::text x")).rows[0];
  await db.exec("insert into public.festivals values(1,'Fixture',true,false,null),(2,'Hidden',false,false,null)");
  await db.query("insert into public.festival_seasons values($1,1,'Fixture Season',$2,$3,'confirmed','scheduled','UTC','reviewed'),($4,2,'Hidden',$2,$3,'confirmed','scheduled','UTC','reviewed')",[season,dates.s,dates.e,privateSeason]);
  await db.query("insert into public.festival_seasons values($1,1,'Past',current_date-10,current_date-1,'confirmed','scheduled','UTC','reviewed')",[pastSeason]);
  await db.query("insert into public.festival_dates values(77,1,$1,$2,$3,'opening','scheduled','general_admission'),(78,1,$1,$2,$3,'opening','cancelled','general_admission'),(79,1,$1,$2,$3,'legacy_season_range','scheduled','general_admission')",[season,dates.w,dates.x]);
  const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
  for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_festival_attendance.sql"])await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
  let seq=500;
  const call=async(actor,op,x={})=>(await db.query("select public.renfo_attendance_command($1,$2,$3) result",[actor,op,JSON.stringify({festivalId:1,...x})])).rows[0].result;
  const set=(actor,id=season,openingId=null,visibility="private",extra={})=>call(actor,"set",{seasonId:id,openingId,visibility,startDate:openingId===null?dates.s:dates.w,endDate:openingId===null?dates.e:dates.x,requestId:uid(seq++),...extra});
  const remove=(actor,openingId=null)=>call(actor,"remove",{seasonId:season,openingId,requestId:uid(seq++)});
  const list=actor=>call(actor,"list");
  await db.exec("set role authenticated");
  await expect(list(a)).rejects.toThrow(/permission denied/);
  await expect(db.exec("select * from renfo_attendance_private.plans")).rejects.toThrow(/permission denied/);
  await db.exec("set role anon");await expect(list(a)).rejects.toThrow(/permission denied/);
  await db.exec("set role service_role");
  await db.query("insert into renfo_friends_private.edges values($1,$2,$1,true),($1,$3,$1,false)",[a,b,c]);
  const initial=await list(a);expect(initial.choices.map(x=>x.openingId)).toEqual([null,77]);expect(initial.mine).toEqual([]);expect(initial.friends).toEqual([]);
  expect(await list(e)).toEqual({error:"not_signed_in"});
  expect(await call(a,"list",{festivalId:2})).toEqual({error:"unavailable"});
  expect(await set(b,privateSeason)).toEqual({error:"unavailable"});
  expect(await set(b,pastSeason)).toEqual({error:"unavailable"});
  expect(await set(b,season,78)).toEqual({error:"unavailable"});
  expect(await set(b,season,79)).toEqual({error:"unavailable"});
  expect(await set(b,season,77,"friends",{startDate:dates.s})).toEqual({error:"refresh_required"});
  expect((await set(b)).mine).toEqual([{seasonId:season,openingId:null,visibility:"private"}]);
  expect((await list(a)).friends).toEqual([]);
  await set(c,season,null,"friends");await set(d,season,null,"friends");
  const receipt=uid(900);
  await set(b,season,77,"friends",{requestId:receipt});
  const visible=await list(a);expect(visible.friends).toEqual([{seasonId:season,openingId:77,id:b,username:"Bob"}]);
  expect((await list(c)).friends).toEqual([]);
  await remove(b,77);
  expect((await set(b,season,77,"friends",{requestId:receipt})).mine).toEqual([{seasonId:season,openingId:null,visibility:"private"}]);
  expect((await list(a)).friends).toEqual([]);
  await set(b,season,null,"friends");
  expect((await list(a)).friends).toHaveLength(1);
  await db.query("insert into renfo_friends_private.blocks values($1,$2)",[b,a]);
  expect((await list(a)).friends).toEqual([]);
  await db.query("delete from renfo_friends_private.blocks where actor=$1",[b]);
  await db.query("delete from renfo_friends_private.edges where low_id=$1 and high_id=$2",[a,b]);
  expect((await list(a)).friends).toEqual([]);
  await db.query("insert into renfo_friends_private.edges values($1,$2,$1,true)",[a,b]);
  await set(b,season,null,"private");
  expect((await list(a)).friends).toEqual([]);
  await set(b,season,77,"friends");
  await db.exec("reset role");
  // A schedule edit never shifts a shared date without renewed consent.
  await db.query("update public.festival_dates set end_date=end_date+1 where id=77");
  await db.exec("set role service_role");
  expect((await list(a)).friends).toEqual([]);
  await db.exec("select public.renfo_purge_attendance()");
  expect((await list(b)).mine).toEqual([{seasonId:season,openingId:null,visibility:"private"}]);
  await db.exec("reset role");await db.query("delete from auth.users where id=$1",[b]);
  expect((await db.query("select count(*)::int n from renfo_attendance_private.plans where user_id=$1",[b])).rows[0].n).toBe(0);
  expect((await db.query("select count(*)::int n from renfo_attendance_private.receipts where actor_id=$1",[b])).rows[0].n).toBe(0);
 }finally{await db.close();}
},20000);