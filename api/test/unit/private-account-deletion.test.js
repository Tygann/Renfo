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
    // season/opening columns before applying the two new migrations in order.
    await db.exec(`alter table public.festivals add column discontinued boolean default false,
      add column legacy_season_id uuid;
      create table public.festival_seasons(id uuid primary key,festival_id bigint references public.festivals(id),
        label text,start_date date,end_date date,date_status text,event_status text,timezone text,origin text);
      alter table public.festival_dates add column season_id uuid references public.festival_seasons(id),
        add column start_date date,add column end_date date,add column record_kind text,
        add column event_status text,add column event_type text;
      grant select on public.festival_seasons,public.festival_dates to service_role;
      insert into public.festival_seasons values(public.fixture_id(801),1,'Fixture Season',current_date+5,current_date+10,'confirmed','scheduled','UTC','reviewed');
      update public.festival_dates set season_id=public.fixture_id(801),start_date=current_date+6,end_date=current_date+7,
        record_kind='opening',event_status='scheduled',event_type='general_admission' where id=1;
      update renfo_guilds_private.events set festival_id=1 where id=public.fixture_id(703);`);
    const [actor, survivor, guild, event, season, request] = (await db.query(
      "select public.fixture_id(n) id from unnest(array[1,2,601,703,801,802]) n"
    )).rows.map(x=>x.id);
    const eventCall=async(user,op,args)=>(await db.query(
      "select public.renfo_guild_event_command($1,$2,$3) result",[user,op,JSON.stringify(args)]
    )).rows[0].result;
    const attendanceCall=async(user,op,args)=>(await db.query(
      "select public.renfo_attendance_command($1,$2,$3) result",[user,op,JSON.stringify({festivalId:1,...args})]
    )).rows[0].result;
    const legacy={guildId:guild,itemId:event,response:"maybe",requestId:request};
    await db.exec("set role service_role");
    expect(await eventCall(actor,"rsvp",legacy)).toEqual({ok:true,id:event});
    const old=(await eventCall(survivor,"detail",{guildId:guild,itemId:event})).event;
    expect(old.counts).toEqual({going:1,maybe:1,notGoing:0});
    expect(old).not.toHaveProperty("attendees");
    await db.exec("reset role");
    for(const suffix of ["_private_festival_attendance.sql","_guild_event_coordination.sql"]){
      await db.exec(readFileSync(new URL(files.find(name=>name.endsWith(suffix)),dir),"utf8"));
    }
    for(const role of ["anon","authenticated"]){
      await db.exec("set role "+role);
      await expect(attendanceCall(actor,"list",{})).rejects.toThrow(/permission denied/);
      await expect(eventCall(actor,"detail",{guildId:guild,itemId:event})).rejects.toThrow(/permission denied/);
      await expect(db.exec("select * from renfo_attendance_private.plans")).rejects.toThrow(/permission denied/);
      await expect(db.exec("select * from renfo_guilds_private.rsvps")).rejects.toThrow(/permission denied/);
    }
    await db.exec("reset role");
    const rls=(await db.query(`select ns.nspname schema,c.relname name,c.relrowsecurity rls
      from pg_class c join pg_namespace ns on ns.oid=c.relnamespace
      where (ns.nspname='renfo_attendance_private' and c.relkind='r')
       or (ns.nspname='renfo_guilds_private' and c.relname in ('events','rsvps')) order by ns.nspname,c.relname`)).rows;
    expect(rls).toHaveLength(5);
    expect(rls.every(x=>x.rls)).toBe(true);
    await db.exec("set role service_role");
    expect(await eventCall(actor,"rsvp",legacy)).toEqual({ok:true,id:event});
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
    await db.exec(fixture("proof"));
    // The actual legacy and current deletion RPCs retain their existing
    // behaviour and remove all new attendance rows/receipts/quota for actor.
    for(const [table,key] of [["plans","user_id"],["receipts","actor_id"],["quota","actor_id"]]){
      expect((await db.query("select count(*)::int n from renfo_attendance_private."+table+" where "+key+"=$1",[actor])).rows[0].n).toBe(0);
      expect((await db.query("select count(*)::int n from renfo_attendance_private."+table+" where "+key+"=$1",[survivor])).rows[0].n).toBe(1);
    }
    await db.exec("set role service_role");
    expect((await attendanceCall(survivor,"list",{})).friends).toEqual([]);
    expect((await eventCall(survivor,"detail",{guildId:guild,itemId:event})).event.attendees).toEqual([]);
  } finally { await db.close(); }
}, 45000);
