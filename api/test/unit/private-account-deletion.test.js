import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { expect, test } from "vitest";
test("account deletion uses live-session authority, reconciles restrictive relational references, and durably scopes media cleanup", async () => {
  const db=new PGlite();
  const fixture=name=>readFileSync(new URL("../fixtures/account-deletion-"+name+".sql",import.meta.url),"utf8");
  const dir=new URL("../../supabase/migrations/",import.meta.url),files=readdirSync(dir);
  try {
    await db.exec(fixture("schema"));
    for(const suffix of ["_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_guild_feed.sql","_private_guild_events.sql","_private_guild_identity.sql","_private_guild_emblem.sql","_private_guild_edit_details.sql","_private_guild_directory.sql","_private_guild_first_primary.sql","_private_guild_member_titles.sql"]) {
      await db.exec(readFileSync(new URL(files.find(name=>name.endsWith(suffix)),dir),"utf8"));
    }
    await db.exec(fixture("social"));
    await db.exec(readFileSync(new URL(files.find(name=>name.endsWith("_account_deletion_cleanup.sql")),dir),"utf8"));
    // Reconcile the pre-existing fixture schedule subset to the published
    // season/opening columns before applying the four new migrations in order.
    await db.exec(`alter table public.festivals add column discontinued boolean default false,
      add column legacy_season_id uuid;
      create table public.festival_seasons(id uuid primary key,festival_id bigint references public.festivals(id),
        label text,start_date date,end_date date,date_status text,event_status text,timezone text,origin text);
      alter table public.festival_dates add column season_id uuid references public.festival_seasons(id),
        add column start_date date,add column end_date date,add column record_kind text,
        add column event_status text,add column event_type text;
      alter table public.festival_checkins add column festival_id integer references public.festivals(id),
        add column attendance_year integer,add column checked_in_at timestamptz,add column distance_miles numeric;
      update public.festival_checkins set festival_id=1,attendance_year=2025,checked_in_at=now()-interval '10 days',distance_miles=1;
      grant select on public.festival_seasons,public.festival_dates,public.festival_checkins to service_role;
      insert into public.festival_seasons values(public.fixture_id(801),1,'Fixture Season',current_date+5,current_date+10,'confirmed','scheduled','UTC','reviewed');
      update public.festival_dates set season_id=public.fixture_id(801),start_date=current_date+6,end_date=current_date+7,
        record_kind='opening',event_status='scheduled',event_type='general_admission' where id=1;
      update renfo_guilds_private.events set festival_id=1 where id=public.fixture_id(703);`);
    const [actor, survivor, guild, event, season, request, party, secondParty, legacyPeer] = (await db.query(
      "select public.fixture_id(n) id from unnest(array[1,2,601,703,801,802,805,806,3]) n"
    )).rows.map(x=>x.id);
    const eventCall=async(user,op,args)=>(await db.query(
      "select public.renfo_guild_event_command($1,$2,$3) result",[user,op,JSON.stringify(args)]
    )).rows[0].result;
    const attendanceCall=async(user,op,args)=>(await db.query(
      "select public.renfo_attendance_command($1,$2,$3) result",[user,op,JSON.stringify({festivalId:1,...args})]
    )).rows[0].result;
    const socialCall=async(fn,user,op,args={})=>(await db.query(
      "select public."+fn+"($1,$2,$3) result",[user,op,JSON.stringify(args)]
    )).rows[0].result;
    const friend=(user,op,args)=>socialCall("renfo_friend_command",user,op,args);
    const link=(user,op,args)=>socialCall("renfo_friend_link_command",user,op,args);
    const meetup=(user,op,args)=>socialCall("renfo_meetup_command",user,op,args);
    const coord=(user,op,args={})=>socialCall("renfo_party_coordination_command",user,op,{groupId:party,...args});
    const feed=(user,op,args={})=>socialCall("renfo_guild_feed_command",user,op,{guildId:guild,...args});
    const react=(user,op,args={})=>socialCall("renfo_guild_feed_reactions",user,op,{guildId:guild,...args});
    const profile=(user,op,args={})=>socialCall("renfo_social_profile_command",user,op,args);
    const announcements=(user,op,args={})=>socialCall("renfo_guild_announcement_preference",user,op,{guildId:guild,...args});
    const photos=(user,op,args={})=>socialCall("renfo_guild_photo_command",user,op,{guildId:guild,...args});
    const photoFeed=(user,op,args={})=>socialCall("renfo_guild_feed_photos",user,op,{guildId:guild,...args});
    const post=(await db.query("select public.fixture_id(702) id")).rows[0].id;
    const digest="a".repeat(64), survivorDigest="b".repeat(64), peerDigest="c".repeat(64);
    const legacy={guildId:guild,itemId:event,response:"maybe",requestId:request};
    await db.exec("set role service_role");
    expect(await eventCall(actor,"rsvp",legacy)).toEqual({ok:true,id:event});
    const oldFeed=await feed(actor,"list");
    const beforeFriends=await friend(actor,"list");
    const beforeParty=await meetup(actor,"create",{groupId:party,name:"Fixture Party"});
    expect(beforeParty.id).toBe(party);
    expect(beforeParty).not.toHaveProperty("rendezvous");
    expect(await meetup(actor,"invite",{groupId:party,targetId:survivor,digest:"d".repeat(64)})).not.toHaveProperty("error");
    expect((await meetup(survivor,"join",{digest:"d".repeat(64)})).id).toBe(party);
    const oldParty=await meetup(survivor,"state",{groupId:party});
    const old=(await eventCall(survivor,"detail",{guildId:guild,itemId:event})).event;
    expect(old.counts).toEqual({going:1,maybe:1,notGoing:0});
    expect(old).not.toHaveProperty("attendees");
    await db.exec("reset role");
    for(const suffix of ["_private_festival_attendance.sql","_guild_event_coordination.sql","_private_friend_links.sql","_private_party_coordination.sql","_private_guild_reactions.sql","_private_social_profiles.sql","_guild_announcement_preferences.sql","_private_guild_feed_photos.sql"]){
      await db.exec(readFileSync(new URL(files.find(name=>name.endsWith(suffix)),dir),"utf8"));
    }
    for(const role of ["anon","authenticated"]){
      await db.exec("set role "+role);
      await expect(attendanceCall(actor,"list",{})).rejects.toThrow(/permission denied/);
      await expect(eventCall(actor,"detail",{guildId:guild,itemId:event})).rejects.toThrow(/permission denied/);
      await expect(db.exec("select * from renfo_attendance_private.plans")).rejects.toThrow(/permission denied/);
      await expect(db.exec("select * from renfo_guilds_private.rsvps")).rejects.toThrow(/permission denied/);
      await expect(link(actor,"preview_link",{digest})).rejects.toThrow(/permission denied/);
      await expect(coord(actor,"coordination")).rejects.toThrow(/permission denied/);
      await expect(react(actor,"list")).rejects.toThrow(/permission denied/);
      await expect(profile(actor,"read")).rejects.toThrow(/permission denied/);
      await expect(announcements(actor,"read")).rejects.toThrow(/permission denied/);
      await expect(photoFeed(actor,"list")).rejects.toThrow(/permission denied/);
      await expect(photos(actor,"read",{})).rejects.toThrow(/permission denied/);
      await expect(db.exec("select public.renfo_guild_photo_cleanup('list','{}')")).rejects.toThrow(/permission denied/);
      for(const table of ["renfo_guilds_private.post_reactions","renfo_guilds_private.announcement_preferences",
        "renfo_friends_private.social_profiles","renfo_friends_private.social_profile_reports","renfo_guilds_private.photos","renfo_guilds_private.photo_deletions","renfo_guilds_private.photo_daily_quota","renfo_guilds_private.photo_month_budget"])
        await expect(db.exec("select * from "+table)).rejects.toThrow(/permission denied/);
      for(const table of ["renfo_friends_private.links","renfo_friends_private.link_issues","renfo_meetups_private.groups","renfo_meetups_private.members"])
        await expect(db.exec("select * from "+table)).rejects.toThrow(/permission denied/);
    }
    await db.exec("reset role");
    const rls=(await db.query(`select ns.nspname schema,c.relname name,c.relrowsecurity rls
      from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
      where (ns.nspname='renfo_attendance_private' and c.relkind='r')
       or (ns.nspname='renfo_guilds_private' and c.relname in ('events','rsvps','post_reactions','announcement_preferences','photos','photo_deletions','photo_daily_quota','photo_month_budget'))
       or (ns.nspname='renfo_friends_private' and c.relname in ('links','link_issues','social_profiles','social_profile_reports'))
       or (ns.nspname='renfo_meetups_private' and c.relname in ('groups','members')) order by ns.nspname,c.relname`)).rows;
    expect(rls).toHaveLength(17);
    expect(rls.every(x=>x.rls)).toBe(true);
    await db.exec("set role service_role");
    expect(await eventCall(actor,"rsvp",legacy)).toEqual({ok:true,id:event});
    expect(await friend(actor,"list")).toEqual(beforeFriends);
    expect(await feed(actor,"list")).toEqual(oldFeed);
    const withReactions=await react(actor,"list");
    expect(await photoFeed(actor,"list")).toEqual(withReactions);
    expect(withReactions.items.map(({reactions:_reactions,...item})=>item)).toEqual(oldFeed.items);
    expect((await profile(actor,"read")).profile).toMatchObject({shareProfile:false,shareVisitHistory:false,revision:0});
    expect(await profile(survivor,"friend",{targetId:actor})).toEqual({profile:null});
    const fixtureID=async(n)=>(await db.query("select public.fixture_id($1) id",[n])).rows[0].id;
    const setProfile={revision:0,persona:"Fixture Persona",interests:"Music",homeFaireId:1,favoriteFaireIds:[1],shareProfile:true,shareVisitHistory:true};
    expect((await profile(actor,"save",{...setProfile,requestId:await fixtureID(821)})).profile).toMatchObject({shareProfile:true,shareVisitHistory:true});
    expect((await profile(survivor,"save",{...setProfile,requestId:await fixtureID(822),shareVisitHistory:false})).profile).toMatchObject({shareProfile:true,shareVisitHistory:false});
    const peer=(await profile(survivor,"friend",{targetId:actor})).profile;
    expect(peer.visits).toEqual([{id:1,name:"Fixture faire",year:2025}]);
    expect(await profile(survivor,"report",{targetId:actor,revision:peer.revision,reason:"spam"})).toEqual({ok:true});
    expect(await react(actor,"react",{itemId:post,requestId:await fixtureID(823),reaction:"like"})).toEqual({ok:true,id:post});
    expect(await react(survivor,"react",{itemId:post,requestId:await fixtureID(824),reaction:"cheer"})).toEqual({ok:true,id:post});
    for(const [user,n] of [[actor,825],[survivor,826]]){
      const initial=await announcements(user,"read");expect(initial.enabled).toBe(false);
      expect(await announcements(user,"enable",{requestId:await fixtureID(n),revision:initial.revision,membershipEpoch:initial.membershipEpoch})).toMatchObject({enabled:true});
    }
    expect((await react(survivor,"list")).items.find(p=>p.id===post).reactions).toEqual({like:1,love:0,cheer:1,mine:"cheer"});
    // Real photo reservation/finalization/attachment, then exercise the actual
    // account deletion RPC. Only the actor's new photo is attached yet so the
    // pre-existing fixture's exact surviving-post count remains unchanged.
    const photoId=await fixtureID(827), survivorPhoto=await fixtureID(828), photoPost=await fixtureID(829);
    const reserved=await photos(actor,"reserve",{photoId,inputDigest:"a".repeat(64)});
    const survivorReserved=await photos(survivor,"reserve",{photoId:survivorPhoto,inputDigest:"b".repeat(64)});
    expect(reserved.storageToken).toBeTruthy();expect(reserved.storageToken).not.toBe(photoId);
    expect(await photos(actor,"finalize",{photoId,storageToken:reserved.storageToken,byteSize:1000})).toEqual({ok:true,id:photoId});
    expect(await photos(survivor,"finalize",{photoId:survivorPhoto,storageToken:survivorReserved.storageToken,byteSize:1200})).toEqual({ok:true,id:survivorPhoto});
    const photoCreate={itemId:photoPost,photoId,body:"Private fixture portrait",requestId:await fixtureID(830)};
    expect(await photoFeed(actor,"create",photoCreate)).toEqual({ok:true,id:photoPost});
    expect(await photoFeed(actor,"create",photoCreate)).toEqual({ok:true,id:photoPost});
    expect((await photoFeed(survivor,"list")).items.find(p=>p.id===photoPost)).toMatchObject({photoId});
    expect((await photoFeed(survivor,"list")).items.find(p=>p.id===photoPost)).not.toHaveProperty("storageToken");
    expect(await photos(survivor,"read",{photoId})).toEqual({storageToken:reserved.storageToken,byteSize:1000});
    const migratedParty=await meetup(survivor,"state",{groupId:party});
    expect({...migratedParty,serverNow:oldParty.serverNow}).toEqual(oldParty);
    const meeting=await coord(actor,"coordination");
    expect(meeting.rendezvous).toBeNull();
    expect(meeting.members.every(m=>m.arrived===false)).toBe(true);
    expect(await coord(actor,"set_rendezvous",{label:"Fixture Gate",latitude:30.12345,longitude:-97.12345,expectedMeetingRevision:meeting.meetingRevision})).not.toHaveProperty("error");
    expect((await coord(survivor,"coordination")).rendezvous.label).toBe("Fixture Gate");
    const oldClient=await meetup(survivor,"state",{groupId:party});
    expect({...oldClient,serverNow:oldParty.serverNow}).toEqual(oldParty);
    expect(await meetup(survivor,"create",{groupId:secondParty,name:"Surviving Party"})).not.toHaveProperty("error");
    expect(await link(actor,"issue_link",{digest})).not.toHaveProperty("error");
    expect(await link(survivor,"issue_link",{digest:survivorDigest})).not.toHaveProperty("error");
    expect(await link(legacyPeer,"issue_link",{digest:peerDigest})).not.toHaveProperty("error");
    const migrated=(await eventCall(survivor,"detail",{guildId:guild,itemId:event})).event;
    expect(migrated).toEqual({...old,meetingPoint:null,shareResponse:false,attendees:[],moreAttendees:false});
    expect(await eventCall(actor,"rsvp",{...legacy,shareResponse:true,requestId:(await db.query("select public.fixture_id(803) id")).rows[0].id})).toEqual({ok:true,id:event});
    expect((await eventCall(survivor,"detail",{guildId:guild,itemId:event})).event.attendees).toEqual([{id:actor,username:"Fixture member",response:"maybe"}]);
    const options=(await attendanceCall(actor,"list",{})).choices;
    const choice=options.find(x=>x.seasonId===season && x.openingId===null);
    expect(choice).toBeTruthy();
    const plan={seasonId:season,startDate:choice.startDate,endDate:choice.endDate,openingId:null,visibility:"friends"};
    expect((await attendanceCall(actor,"set",{...plan,requestId:request})).mine).toHaveLength(1);
    expect((await attendanceCall(survivor,"list",{})).friends).toHaveLength(1);
    expect((await attendanceCall(survivor,"set",{...plan,visibility:"private",requestId:request})).mine).toHaveLength(1);
    await db.exec("reset role");
    // Existing fixture uses real current and legacy deletion RPCs; add live
    // link and stationary point state before they run, preserving other users.
    await db.exec(fixture("proof"));
    for(const table of ["links","link_issues"]){
      expect((await db.query("select count(*)::int n from renfo_friends_private."+table+" where owner_id in ($1,$2)",[actor,legacyPeer])).rows[0].n).toBe(0);
      expect((await db.query("select count(*)::int n from renfo_friends_private."+table+" where owner_id=$1",[survivor])).rows[0].n).toBe(1);
    }
    expect((await db.query("select count(*)::int n from renfo_meetups_private.groups where id=$1",[party])).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int n from renfo_meetups_private.groups where id=$1",[secondParty])).rows[0].n).toBe(1);
    // The actual legacy and current deletion RPCs retain their existing
    // behaviour and remove all new attendance rows/receipts/quota for actor.
    for(const [table,key] of [["plans","user_id"],["receipts","actor_id"],["quota","actor_id"]]){
      expect((await db.query("select count(*)::int n from renfo_attendance_private."+table+" where "+key+"=$1",[actor])).rows[0].n).toBe(0);
      expect((await db.query("select count(*)::int n from renfo_attendance_private."+table+" where "+key+"=$1",[survivor])).rows[0].n).toBe(1);
    }
    for(const [table,key] of [["renfo_guilds_private.post_reactions","user_id"],["renfo_guilds_private.announcement_preferences","user_id"],["renfo_friends_private.social_profiles","user_id"]]){
      expect((await db.query("select count(*)::int n from "+table+" where "+key+"=$1",[actor])).rows[0].n).toBe(0);
      expect((await db.query("select count(*)::int n from "+table+" where "+key+"=$1",[survivor])).rows[0].n).toBe(1);
    }
    expect((await db.query("select count(*)::int n from renfo_friends_private.social_profile_reports where target_id=$1",[actor])).rows[0].n).toBe(0);
    await db.exec("set role service_role");
    expect(await profile(survivor,"friend",{targetId:actor})).toEqual({error:"unavailable"});
    expect((await react(survivor,"list")).items.find(p=>p.id===post).reactions).toEqual({like:0,love:0,cheer:1,mine:"cheer"});
    expect((await announcements(survivor,"read")).enabled).toBe(true);
    expect(await photos(survivor,"read",{photoId})).toEqual({error:"unavailable"});
    expect((await db.query("select count(*)::int n from renfo_guilds_private.photos where id=$1",[photoId])).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int n from renfo_guilds_private.photo_deletions where object_token=$1",[reserved.storageToken])).rows[0].n).toBe(1);
    expect((await db.query("select count(*)::int n from renfo_guilds_private.photos where id=$1",[survivorPhoto])).rows[0].n).toBe(1);
    expect((await db.query("select count(*)::int n from renfo_guilds_private.photo_deletions where object_token=$1",[survivorReserved.storageToken])).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int n from renfo_guilds_private.photo_daily_quota where user_id=$1",[actor])).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int n from renfo_guilds_private.photo_daily_quota where user_id=$1",[survivor])).rows[0].n).toBe(1);
    const survivingPost=await fixtureID(831);
    expect(await photoFeed(survivor,"create",{itemId:survivingPost,photoId:survivorPhoto,body:"Surviving private portrait",requestId:await fixtureID(832)})).toEqual({ok:true,id:survivingPost});
    expect(await photos(survivor,"read",{photoId:survivorPhoto})).toEqual({storageToken:survivorReserved.storageToken,byteSize:1200});
    expect(await coord(survivor,"coordination")).toEqual({error:"unavailable"});
    expect(await link(survivor,"preview_link",{digest})).toEqual({error:"unavailable"});
    expect((await attendanceCall(survivor,"list",{})).friends).toEqual([]);
    expect((await eventCall(survivor,"detail",{guildId:guild,itemId:event})).event.attendees).toEqual([]);
  } finally { await db.close(); }
}, 45000);
