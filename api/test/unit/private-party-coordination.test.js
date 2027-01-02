import {readFileSync,readdirSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {expect,test} from "vitest";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const [a,b,c,d,anon]=[1,2,3,4,5].map(uid), groupId=uid(100);
test("party points are owner-selected, authorized and temporary; arrival is self-reported and revision-safe",async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
  create role fixture_auth_admin;create schema auth;create table auth.users(id uuid primary key,is_anonymous boolean not null default false);
  grant usage on schema auth to fixture_auth_admin;grant select,delete on auth.users to fixture_auth_admin;
  create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text);
  grant usage on schema auth to service_role;grant select on public.profiles to service_role;`);
  for(const [id,name] of [[a,"Owner"],[b,"Friend"],[c,"Second"],[d,"Outsider"],[anon,"Anonymous"]]){await db.query("insert into auth.users values($1,$2)",[id,id===anon]);await db.query("insert into public.profiles values($1,$2)",[id,name]);}
  const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
  for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_party_coordination.sql"])await db.exec(readFileSync(new URL(files.find(n=>n.endsWith(suffix)),dir),"utf8"));
  const call=async(fn,actor,op,args={})=>(await db.query(`select public.${fn}($1,$2,$3) result`,[actor,op,JSON.stringify(args)])).rows[0].result;
  const party=(who,op,args={})=>call("renfo_meetup_command",who,op,{groupId,...args});
  const coord=(who,op,args={})=>call("renfo_party_coordination_command",who,op,{groupId,...args});
  const friend=(who,op,args={})=>call("renfo_friend_command",who,op,args);
  await db.exec("set role authenticated");
  await expect(coord(a,"coordination")).rejects.toThrow(/permission denied/);
  await expect(db.exec("select * from renfo_meetups_private.groups")).rejects.toThrow(/permission denied/);
  await db.exec("set role service_role");
  expect(await coord(anon,"coordination")).toEqual({error:"not_signed_in"});
  const created=await party(a,"create",{name:"Faire"});
  expect(created.id).toBe(groupId);
  const initial=await coord(a,"coordination");
  expect(initial.rendezvous).toBeNull();expect(initial.members).toEqual([{id:created.memberId,alias:"Owner",arrived:false}]);
  expect(await coord(d,"coordination")).toEqual({error:"unavailable"});
  for(const [who,name,i] of [[b,"Friend",10],[c,"Second",20]]){
    await friend(a,"request",{username:name,targetId:who,requestId:uid(i)});
    await friend(who,"accept",{targetId:a,requestId:uid(i+1)});
    const digest=(i===10?"b":"c").repeat(64);
    await party(a,"invite",{targetId:who,digest});
    expect(await coord(who,"coordination")).toEqual({error:"unavailable"}); // invitation isn't membership
    expect((await party(who,"join",{digest})).id).toBe(groupId);
  }
  await friend(b,"request",{username:"Second",targetId:c,requestId:uid(30)});
  await friend(c,"accept",{targetId:b,requestId:uid(31)});
  const point={label:"Main gate",latitude:30.12345,longitude:-97.54321,expectedMeetingRevision:initial.meetingRevision};
  expect(await coord(b,"set_rendezvous",point)).toEqual({error:"unavailable"});
  expect(await coord(a,"set_rendezvous",{...point,latitude:90.1})).toEqual({error:"invalid_request"});
  expect(await coord(a,"set_rendezvous",{...point,latitude:30.123456})).toEqual({error:"invalid_request"});
  const set=await coord(a,"set_rendezvous",point);
  expect(set.rendezvous).toEqual({label:point.label,latitude:point.latitude,longitude:point.longitude});
  expect(set.meetingRevision).not.toBe(initial.meetingRevision);
  expect((await coord(a,"set_rendezvous",point)).meetingRevision).toBe(set.meetingRevision);
  const bSnapshot=await coord(b,"coordination");
  expect(bSnapshot.rendezvous).toEqual(set.rendezvous);
  const arrivedArgs={expectedMeetingRevision:bSnapshot.meetingRevision,expectedArrivalRevision:bSnapshot.arrivalRevision,arrived:true};
  const arrived=await coord(b,"set_arrival",arrivedArgs);
  expect(arrived.members.find(m=>m.id===bSnapshot.memberId).arrived).toBe(true);
  expect((await coord(a,"coordination")).members.find(m=>m.id===bSnapshot.memberId).arrived).toBe(true);
  expect((await coord(b,"set_arrival",arrivedArgs)).arrivalRevision).toBe(arrived.arrivalRevision);
  const undo=await coord(b,"set_arrival",{...arrivedArgs,arrived:false,expectedArrivalRevision:arrived.arrivalRevision});
  expect(undo.members.find(m=>m.id===bSnapshot.memberId).arrived).toBe(false);
  expect(await coord(b,"set_arrival",arrivedArgs)).toEqual({error:"refresh_required"});
  const cSnapshot=await coord(c,"coordination");
  await coord(c,"set_arrival",{arrived:true,expectedMeetingRevision:cSnapshot.meetingRevision,expectedArrivalRevision:cSnapshot.arrivalRevision});
  await friend(b,"block",{targetId:c,requestId:uid(32)});
  expect((await coord(b,"coordination")).members.some(m=>m.id===cSnapshot.memberId)).toBe(false);
  const revised=await coord(a,"set_rendezvous",{...point,label:"Second gate",expectedMeetingRevision:set.meetingRevision});
  expect(revised.members.every(m=>!m.arrived)).toBe(true);
  expect(await coord(a,"set_rendezvous",point)).toEqual({error:"refresh_required"});
  expect(await coord(b,"set_arrival",{...arrivedArgs,expectedArrivalRevision:undo.arrivalRevision})).toEqual({error:"refresh_required"});
  // No live-position permission or samples were ever set by this flow.
  expect((await db.query("select lease_until,latitude,longitude from renfo_meetups_private.members")).rows.every(m=>m.lease_until===null&&m.latitude===null&&m.longitude===null)).toBe(true);
  await party(a,"remove",{peerId:bSnapshot.memberId});
  expect(await coord(b,"coordination")).toEqual({error:"unavailable"});
  await friend(a,"remove",{targetId:c,requestId:uid(33)});
  expect(await coord(c,"coordination")).toEqual({error:"unavailable"});
  const cleared=await coord(a,"clear_rendezvous",{expectedMeetingRevision:revised.meetingRevision});
  expect(cleared.rendezvous).toBeNull();
  await db.query("update renfo_meetups_private.groups set expires_at=now()-interval '1 second' where id=$1",[groupId]);
  expect(await coord(a,"coordination")).toEqual({error:"unavailable"});
  await db.exec("select public.renfo_purge_meetups()");
  expect((await db.query("select * from renfo_meetups_private.groups")).rows).toHaveLength(0);
  // A fresh owner's deletion purges the stationary point and membership
  // without granting the restricted auth deletion role any private reads.
  const fresh=uid(101);
  await party(a,"create",{groupId:fresh,name:"Second Faire"});
  const freshState=await coord(a,"coordination",{groupId:fresh});
  await coord(a,"set_rendezvous",{groupId:fresh,label:"Gate",latitude:1,longitude:2,expectedMeetingRevision:freshState.meetingRevision});
  await db.exec("set role fixture_auth_admin");
  await expect(db.exec("select * from renfo_meetups_private.groups")).rejects.toThrow(/permission denied/);
  await db.query("delete from auth.users where id=$1",[a]);
  await db.exec("set role service_role");
  expect((await db.query("select * from renfo_meetups_private.groups")).rows).toHaveLength(0);
 }finally{await db.close();}
},30000);
