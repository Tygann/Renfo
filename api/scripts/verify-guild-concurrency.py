#!/usr/bin/env python3
"""Independent real PostgreSQL guild transaction proof, entirely synthetic.

Pass the local PostgreSQL bin directory; --sharedir is for relocated packages.
A new temporary loopback-only database is created and always stopped/deleted.
No project connection URL, credentials, Supabase data, or persistent DB is used.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import socket
import subprocess
import tempfile
from threading import Barrier
import time

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--bin-dir", type=Path, required=True)
parser.add_argument("--sharedir", type=Path)
args = parser.parse_args()
bin_dir = args.bin_dir.resolve()
migrations = Path(__file__).resolve().parents[1] / "supabase" / "migrations"


def uid(n):
    return f"00000000-0000-4000-8000-{n:012d}"


def run(program, *argv, input=None):
    return subprocess.run([str(bin_dir / program), *map(str, argv)],
                          input=input, text=True, check=True,
                          capture_output=True, timeout=60).stdout


with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]

with tempfile.TemporaryDirectory(prefix="renfo-guild-proof-") as directory:
    base = Path(directory)
    data = base / "data"
    init = ["-D", data, "-A", "trust", "-U", "fixture", "--no-locale", "--encoding=UTF8"]
    if args.sharedir:
        init.extend(["-L", args.sharedir.resolve()])
    run("initdb", *init)
    run("pg_ctl", "-D", data, "-l", base / "server.log",
        "-o", f"-h 127.0.0.1 -p {port} -c unix_socket_directories='' -c max_connections=20 -c shared_buffers=32MB", "-w", "start")

    def sql(query):
        return run("psql", "--no-psqlrc", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
                   "-h", "127.0.0.1", "-p", port, "-U", "fixture", "-d", "postgres",
                   input=query)

    def command(actor, op, cmd=None, name="renfo_guild_command"):
        payload = json.dumps(cmd or {}).replace("'", "''")
        return f"select public.{name}('{actor}','{op}','{payload}'::jsonb);"

    def call(actor, op, cmd=None, name="renfo_guild_command"):
        return json.loads(sql("set role service_role;" + command(actor, op, cmd, name)).strip())

    def together(*calls):
        barrier = Barrier(len(calls))
        def task(params):
            barrier.wait(timeout=5)
            return call(*params)
        with ThreadPoolExecutor(max_workers=len(calls)) as pool:
            return list(pool.map(task, calls))

    def once(result1, result2):
        assert sorted([result1.get("ok", False), result2.get("ok", False)]) == [False, True], (result1, result2)

    try:
        sql("""create role anon; create role authenticated; create role service_role bypassrls;
               create schema auth; create table auth.users(id uuid primary key,is_anonymous boolean not null default false);
               create table public.profiles(id uuid primary key references auth.users(id) on delete cascade,username text,role text default 'user');
               grant select on public.profiles to service_role; grant usage on schema auth to service_role;""")
        for n in range(1, 10):
            sql(f"insert into auth.users values('{uid(n)}',false); insert into public.profiles(id,username,role) values('{uid(n)}','Member{n}','{'admin' if n==9 else 'user'}');")
        for suffix in ("_private_friends.sql", "_private_meetup_sharing.sql", "_private_people_sharing.sql",
                       "_private_people_nearby.sql", "_general_social_availability.sql",
                       "_private_friend_discoverability.sql", "_private_guilds.sql", "_guild_moderation.sql"):
            file, = migrations.glob("*" + suffix)
            sql(file.read_text())
        a,b,c,d,e,f,admin = [uid(n) for n in (1,2,3,4,5,6,9)]
        g, code = uid(100), uid(101)
        create = {"requestId":g,"name":"Fixture Guild","description":""}
        r1,r2=together((a,"create",create),(a,"create",create))
        assert r1==r2=={"ok":True,"guildId":g}, (r1,r2)
        assert sql(f"select count(*) from renfo_guilds_private.guilds where id='{g}';").strip()=="1"
        print("PASS concurrent duplicate create: one guild, same acknowledgement")
        assert call(a,"create_link",{"guildId":g,"requestId":uid(102),"token":code})["ok"]
        r1,r2=together((b,"accept_link",{"guildId":g,"requestId":uid(103),"token":code}),
                       (c,"accept_link",{"guildId":g,"requestId":uid(104),"token":code}))
        once(r1,r2)
        member=b if r1.get("ok") else c
        outsider=c if member==b else b
        assert sql(f"select count(*) from renfo_guilds_private.members where guild_id='{g}';").strip()=="2"
        print("PASS concurrent one-time code: one winner, one unavailable")
        assert call(a,"promote",{"guildId":g,"targetId":member,"requestId":uid(105)})["ok"]
        second_code=uid(106)
        assert call(member,"create_link",{"guildId":g,"requestId":uid(107),"token":second_code})["ok"]
        # Lock the guild through a committed demotion, then send a concurrent
        # accept on another connection; it must wait and observe revocation.
        demote=command(a,"demote",{"guildId":g,"targetId":member,"requestId":uid(108)})
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,"begin;set role service_role;"+demote+"select pg_sleep(1);commit;")
            # Observe that demotion holds a real advisory transaction lock.
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline, "demote lock not observed"
                time.sleep(.02)
            accepted=pool.submit(call,outsider,"accept_link",{"guildId":g,"requestId":uid(109),"token":second_code})
            assert json.loads(pending.result().strip().splitlines()[0])["ok"]
            assert accepted.result()=={"error":"unavailable"}
        print("PASS demotion wins over concurrent invitation acceptance")
        for i,user in enumerate((d,e,f),120):
            code_id=uid(i+10)
            assert call(a,"create_link",{"guildId":g,"requestId":uid(i),"token":code_id})["ok"]
            assert call(user,"accept_link",{"guildId":g,"requestId":uid(i+30),"token":code_id})["ok"]
        assert call(a,"resign",{"guildId":g,"requestId":uid(180)})["ok"]
        r1,r2=together((d,"claim",{"guildId":g,"requestId":uid(181)}),(e,"claim",{"guildId":g,"requestId":uid(182)}))
        once(r1,r2)
        owner=d if r1.get("ok") else e
        assert sql(f"select owner_id from renfo_guilds_private.guilds where id='{g}';").strip()==owner
        print("PASS simultaneous owner claim: one winner")
        report={"guildId":g,"kind":"member","targetId":member,"reason":"harassment","requestId":uid(190)}
        r1,r2=together((f,"report",report,"renfo_guild_report_command"),
                       (f,"report",{**report,"requestId":uid(191)},"renfo_guild_report_command"))
        assert r1==r2 and r1["ok"]
        assert sql(f"select count(*) from renfo_guilds_private.reports where guild_id='{g}';").strip()=="1"
        assert call(admin,"resolve",{"reportId":r1["id"],"action":"dismiss"},"renfo_guild_report_command")["ok"]
        for request_id in (uid(190),uid(191)):
            assert call(f,"report",{**report,"requestId":request_id},"renfo_guild_report_command")==r1
        assert call(admin,"list",{}, "renfo_guild_report_command")=={"items":[]}
        print("PASS concurrent report retries and resolved replay do not reopen")
        # Simulate a guild being removed while its moderator action waits for
        # the same guild lock. A stale pre-lock report reference is not success.
        assert call(f,"report",{**report,"requestId":uid(192)},"renfo_guild_report_command")["ok"]
        deletion=f"begin;select pg_advisory_xact_lock(hashtextextended('{g}',32));delete from renfo_guilds_private.guilds where id='{g}';select pg_sleep(1);commit;"
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,deletion)
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline, "deletion lock not observed"
                time.sleep(.02)
            resolution=pool.submit(call,admin,"resolve",{"reportId":r1["id"],"action":"remove"},"renfo_guild_report_command")
            pending.result()
            assert resolution.result()=={"error":"unavailable"}
        print("PASS deleted report cannot produce false moderator acknowledgement")
        assert sql("select count(*) from pg_class c join pg_namespace n on c.relnamespace=n.oid where n.nspname='renfo_guilds_private' and c.relkind='r' and c.relrowsecurity;").strip()=="7"
        assert sql("select has_function_privilege('authenticated','public.renfo_guild_command(uuid,text,jsonb)','execute');").strip()=="f"
        assert sql("select has_function_privilege('anon','public.renfo_guild_report_command(uuid,text,jsonb)','execute');").strip()=="f"
        print("PASS exact schema RLS and RPC grants")
        # The preceding moderator race intentionally deletes its fixture guild.
        # Start a distinct legitimate member group for feed/events tests.
        g=uid(210)
        assert call(owner,"create",{"requestId":g,"name":"Fixture Activity Guild","description":""})["ok"]
        for i,user in enumerate((member,f),211):
            code_id=uid(i+4)
            assert call(owner,"create_link",{"guildId":g,"requestId":uid(i),"token":code_id})["ok"]
            assert call(user,"accept_link",{"guildId":g,"requestId":uid(i+2),"token":code_id})["ok"]
        file, = migrations.glob("*_private_guild_feed.sql")
        sql(file.read_text())
        feed="renfo_guild_feed_command"
        post={"guildId":g,"itemId":uid(220),"requestId":uid(221),"body":"Fixture post"}
        r1,r2=together((owner,"create",post,feed),(owner,"create",post,feed))
        assert r1==r2=={"ok":True,"id":post["itemId"]}
        assert sql(f"select count(*) from renfo_guilds_private.posts where id='{post['itemId']}';").strip()=="1"
        assert call(member,"create",{**post,"requestId":uid(222)},feed)=={"error":"refresh_required"}
        print("PASS concurrent retry creates one post; another member cannot hijack its ID")
        comment={"guildId":g,"postId":post["itemId"],"itemId":uid(223),"requestId":uid(224),"body":"Fixture reply"}
        r1,r2=together((member,"comment",comment,feed),(member,"comment",comment,feed))
        assert r1==r2=={"ok":True,"id":comment["itemId"]}
        assert sql(f"select count(*) from renfo_guilds_private.comments where id='{comment['itemId']}';").strip()=="1"
        print("PASS concurrent retry creates one comment")
        remove=command(owner,"remove",{"guildId":g,"targetId":member,"requestId":uid(225)})
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,"begin;set role service_role;"+remove+"select pg_sleep(1);commit;")
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline, "member removal lock not observed"
                time.sleep(.02)
            write=pool.submit(call,member,"create",{"guildId":g,"itemId":uid(226),"requestId":uid(227),"body":"Late post"},feed)
            assert json.loads(pending.result().strip().splitlines()[0])["ok"]
            assert write.result()=={"error":"unavailable"}
        assert call(member,"list",{"guildId":g},feed)=={"error":"unavailable"}
        print("PASS membership removal wins over concurrent post and read is revoked")
        assert sql("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='renfo_guilds_private' and c.relkind='r' and c.relrowsecurity;").strip()=="9"
        assert sql("select has_function_privilege('authenticated','public.renfo_guild_feed_command(uuid,text,jsonb)','execute');").strip()=="f"
        print("PASS feed schema RLS and RPC privilege")
        sql("create table public.festivals(id integer primary key,name text,is_published boolean);insert into public.festivals values(1,'Fixture Faire',true),(2,'Other Faire',true);grant select on public.festivals to service_role;")
        file, = migrations.glob("*_private_guild_events.sql")
        sql(file.read_text())
        events="renfo_guild_event_command"
        start=datetime.now(timezone.utc)+timedelta(days=1)
        event={"guildId":g,"itemId":uid(300),"requestId":uid(301),"title":"Fixture Gathering","festivalId":1,
               "startsAt":start.isoformat(),"endsAt":(start+timedelta(hours=4)).isoformat(),"timezone":"America/Chicago","meetingSpot":"Camp pavilion"}
        r1,r2=together((owner,"create",event,events),(owner,"create",event,events))
        assert r1==r2=={"ok":True,"id":event["itemId"]}
        assert sql(f"select count(*) from renfo_guilds_private.events where id='{event['itemId']}';").strip()=="1"
        print("PASS simultaneous event retry creates one feed entry and one event")
        response={"guildId":g,"itemId":event["itemId"],"requestId":uid(302),"response":"going"}
        r1,r2=together((f,"rsvp",response,events),(f,"rsvp",response,events))
        assert r1==r2=={"ok":True,"id":event["itemId"]}
        assert call(owner,"detail",{"guildId":g,"itemId":event["itemId"]},events)["event"]["counts"]=={"going":1,"maybe":0,"notGoing":0}
        r1,r2=together((f,"rsvp",{**response,"requestId":uid(303),"response":"maybe"},events),
                       (f,"rsvp",{**response,"requestId":uid(304),"response":"not_going"},events))
        assert r1==r2=={"ok":True,"id":event["itemId"]}
        counts=call(owner,"detail",{"guildId":g,"itemId":event["itemId"]},events)["event"]["counts"]
        assert sum(counts.values())==1 and counts["going"]==0
        print("PASS repeated concurrent RSVP retains one member response")
        cancellation=command(owner,"cancel",{"guildId":g,"itemId":event["itemId"],"requestId":uid(305),"revision":1},events)
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,"begin;set role service_role;"+cancellation+"select pg_sleep(1);commit;")
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline, "event cancellation lock not observed"
                time.sleep(.02)
            late=pool.submit(call,f,"rsvp",{**response,"requestId":uid(306)},events)
            assert json.loads(pending.result().strip().splitlines()[0])["ok"]
            assert late.result()=={"error":"unavailable"}
        assert call(f,"detail",{"guildId":g,"itemId":event["itemId"]},events)["event"]["cancelled"] is True
        print("PASS cancellation wins over concurrent RSVP; cancelled event remains visible")
        assert sql("select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='renfo_guilds_private' and c.relkind='r' and c.relrowsecurity;").strip()=="11"
        assert sql("select has_function_privilege('authenticated','public.renfo_guild_event_command(uuid,text,jsonb)','execute');").strip()=="f"
        print("PASS event schema RLS and RPC privilege")
        file, = migrations.glob("*_private_guild_identity.sql")
        sql(file.read_text())
        identity="renfo_guild_identity_command"
        u,v=uid(7),uid(8)
        create1={"requestId":uid(400),"name":"Fixture duplicate name","tag":"OAK1","crest":"oak"}
        create2={"requestId":uid(401),"name":"Fixture duplicate name","tag":"oak1","crest":"moon"}
        r1,r2=together((u,"create",create1,identity),(v,"create",create2,identity))
        once(r1,r2)
        loser=v if r1.get("ok") else u
        loser_create=create2 if r1.get("ok") else create1
        assert (r2 if r1.get("ok") else r1)=={"error":"tag_unavailable"}
        assert sql("select count(*) from renfo_guilds_private.guilds where tag='OAK1';").strip()=="1"
        assert sql(f"select count(*) from renfo_guilds_private.guilds where id='{loser_create['requestId']}';").strip()=="0"
        assert call(loser,"create",{**loser_create,"tag":"MOON1"},identity)["ok"]
        print("PASS simultaneous case-insensitive tag claim creates only one guild, loser can retry safely")
        sql(f"update renfo_guilds_private.guilds set tag_changed_at=now()-interval '25 hours' where id in ('{create1['requestId']}','{create2['requestId']}');")
        tag1=sql(f"select tag from renfo_guilds_private.guilds where id='{create1['requestId']}';").strip()
        tag2=sql(f"select tag from renfo_guilds_private.guilds where id='{create2['requestId']}';").strip()
        r1,r2=together((u,"set_identity",{"guildId":create1["requestId"],"requestId":uid(402),"expectedTag":tag1,"tag":"RUNE","crest":"rose"},identity),
                       (v,"set_identity",{"guildId":create2["requestId"],"requestId":uid(403),"expectedTag":tag2,"tag":"rune","crest":"sun"},identity))
        once(r1,r2)
        assert (r2 if r1.get("ok") else r1)=={"error":"tag_unavailable"}
        assert sql("select count(*) from renfo_guilds_private.guilds where tag='RUNE';").strip()=="1"
        print("PASS concurrent rename enforces global uniqueness without losing either guild")
        assert call(owner,"set_identity",{"guildId":g,"requestId":uid(404),"expectedTag":None,"tag":"FAIRE","crest":"sun"},identity)["ok"]
        assert call(f,"set_primary",{"guildId":g,"requestId":uid(405)},identity)["ok"]
        assert call(f,"set_badge_visibility",{"guildId":g,"visible":True,"requestId":uid(406)},identity)["ok"]
        sql(f"insert into renfo_friends_private.edges(low_id,high_id,requester,accepted) values(least('{a}'::uuid,'{f}'::uuid),greatest('{a}'::uuid,'{f}'::uuid),'{a}',true);")
        badge=lambda:json.loads(sql(f"set role service_role;select public.renfo_guild_badges('{a}',array['{f}'::uuid]);").strip())
        assert badge()=={f:{"tag":"FAIRE","crest":"sun"}}
        report_badge="renfo_guild_badge_report"
        badge_args={"targetId":f,"observedTag":"FAIRE","reason":"objectionable","requestId":uid(410)}
        revocation=command(f,"set_badge_visibility",{"guildId":g,"visible":False,"requestId":uid(411)},identity)
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,"begin;set role service_role;"+revocation+"select pg_sleep(1);commit;")
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline,"badge revocation lock not observed"
                time.sleep(.02)
            report_wait=pool.submit(call,a,"report_badge",badge_args,report_badge)
            assert json.loads(pending.result().strip().splitlines()[0])["ok"]
            assert report_wait.result()=={"error":"unavailable"}
        assert badge()=={}
        assert call(f,"set_badge_visibility",{"guildId":g,"visible":True,"requestId":uid(412)},identity)["ok"]
        r1,r2=together((a,"report_badge",badge_args,report_badge),(a,"report_badge",{**badge_args,"requestId":uid(413)},report_badge))
        assert r1==r2 and r1["ok"]
        assert sql(f"select count(*) from renfo_guilds_private.reports where guild_id='{g}' and badge_only;").strip()=="1"
        print("PASS badge revocation beats concurrent report; visible accepted-friend report deduplicates")
        remove=command(owner,"remove",{"guildId":g,"targetId":f,"requestId":uid(407)})
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,"begin;set role service_role;"+remove+"select pg_sleep(1);commit;")
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline,"primary member removal lock not observed"
                time.sleep(.02)
            selection=pool.submit(call,f,"set_primary",{"guildId":g,"requestId":uid(408)},identity)
            assert json.loads(pending.result().strip().splitlines()[0])["ok"]
            assert selection.result()=={"error":"unavailable"}
        assert badge()=={}
        assert sql(f"select count(*) from renfo_guilds_private.primary_guilds where user_id='{f}';").strip()=="0"
        print("PASS member removal wins over concurrent primary selection; opted-in badge and preference cascade away")
        assert call(a,"report_badge",{**badge_args,"requestId":uid(414)},report_badge)=={"error":"unavailable"}
        assert call(a,"report_badge",badge_args,report_badge)==r1
        assert call(admin,"resolve",{"reportId":r1["id"],"action":"remove"},"renfo_guild_report_command")["ok"]
        assert sql(f"select name||':'||coalesce(tag,'') from renfo_guilds_private.guilds where id='{g}';").strip()=="Fixture Activity Guild:"
        assert sql(f"select count(*) from renfo_guilds_private.posts where guild_id='{g}';").strip()=="2"
        print("PASS moderator clears exact reported tag only, keeps guild name/activity and no new report after removal")
        assert sql("select count(*) from pg_class c join pg_namespace n on c.relnamespace=n.oid where n.nspname='renfo_guilds_private' and c.relkind='r' and c.relrowsecurity;").strip()=="12"
        for role in ("anon","authenticated"):
            for proc in ("renfo_guild_identity_command(uuid,text,jsonb)","renfo_guild_badges(uuid,uuid[])","renfo_guild_badge_report(uuid,text,jsonb)"):
                assert sql(f"select has_function_privilege('{role}','public.{proc}','execute');").strip()=="f"
        print("PASS identity RLS and service-only RPC privileges")
        file, = migrations.glob("*_private_guild_emblem.sql")
        sql(file.read_text())
        emblem="renfo_guild_emblem_command"
        custom_id=uid(960)
        custom={"requestId":custom_id,"name":"Fixture Emblem","tag":"NEWX","crest":"oak","emblemColor":"ocean","emblemShape":"hexagon"}
        different={**custom,"emblemColor":"gold","emblemShape":"circle"}
        r1,r2=together((u,"create",custom,emblem),(u,"create",different,emblem))
        once(r1,r2)
        assert (r2 if r1.get("ok") else r1)=={"error":"refresh_required"}
        winner=custom if r1.get("ok") else different
        assert call(u,"create",winner,emblem)=={"ok":True,"guildId":custom_id}
        current=call(u,"detail",{"guildId":custom_id},identity)["guild"]
        assert (current["emblemColor"],current["emblemShape"])==(winner["emblemColor"],winner["emblemShape"])
        assert sql(f"select count(*) from renfo_guilds_private.guilds where id='{custom_id}';").strip()=="1"
        print("PASS concurrent emblem create: changed payload rejected, matching replay one guild")
        epoch=current["tagChangedAt"]
        change={"guildId":custom_id,"requestId":uid(961),"expectedTag":"NEWX","tag":"NEWX","crest":"moon","emblemColor":"slate","emblemShape":"shield"}
        alternate={**change,"emblemColor":"crimson","emblemShape":"circle"}
        r1,r2=together((u,"set_identity",change,emblem),(u,"set_identity",alternate,emblem))
        once(r1,r2)
        assert (r2 if r1.get("ok") else r1)=={"error":"refresh_required"}
        winner=change if r1.get("ok") else alternate
        current=call(u,"detail",{"guildId":custom_id},identity)["guild"]
        assert (current["emblemColor"],current["emblemShape"],current["tagChangedAt"])==(winner["emblemColor"],winner["emblemShape"],epoch)
        same={**change,"requestId":uid(962)}
        r1,r2=together((u,"set_identity",same,emblem),(u,"set_identity",same,emblem))
        assert r1==r2=={"ok":True,"guildId":custom_id}
        assert call(u,"set_identity",{"guildId":custom_id,"requestId":uid(963),"expectedTag":"NEWX","tag":"NEWX","crest":"sun"},identity)["ok"]
        current=call(u,"detail",{"guildId":custom_id},identity)["guild"]
        assert (current["crest"],current["emblemColor"],current["emblemShape"],current["tagChangedAt"])==("sun","slate","shield",epoch)
        print("PASS concurrent emblem edits are atomic/idempotent, old crest change preserves explicit pair and tag epoch")
        sql(f"insert into renfo_guilds_private.members(guild_id,user_id) values('{custom_id}','{v}'),('{custom_id}','{a}');")
        transfer=command(u,"transfer",{"guildId":custom_id,"targetId":v,"requestId":uid(964)})
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,"begin;set role service_role;"+transfer+"select pg_sleep(1);commit;")
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline,"emblem transfer lock not observed"
                time.sleep(.02)
            late=pool.submit(call,u,"set_identity",{**alternate,"requestId":uid(965)},emblem)
            assert json.loads(pending.result().strip().splitlines()[0])["ok"]
            assert late.result()=={"error":"unavailable"}
        assert call(v,"set_identity",{**alternate,"requestId":uid(966)},emblem)["ok"]
        print("PASS ownership transfer beats stale owner emblem edit; new owner can edit")
        assert call(a,"set_primary",{"guildId":custom_id,"requestId":uid(967)},identity)["ok"]
        assert call(a,"set_badge_visibility",{"guildId":custom_id,"visible":True,"requestId":uid(968)},identity)["ok"]
        assert call(a,"own_badge",{},identity)["badge"]=={"tag":"NEWX","crest":"moon","emblemColor":"crimson","emblemShape":"circle"}
        r1,r2=together((a,"set_badge_visibility",{"guildId":custom_id,"visible":False,"requestId":uid(969)},identity),
                       (v,"set_identity",{**change,"requestId":uid(970)},emblem))
        assert r1["ok"] and r2["ok"]
        assert call(a,"own_badge",{},identity)["badge"] is None
        assert call(a,"list",{},identity)["badgeVisible"] is False
        print("PASS concurrent emblem edit cannot restore revoked primary badge visibility")
        for role in ("anon","authenticated"):
            assert sql(f"select has_function_privilege('{role}','public.renfo_guild_emblem_command(uuid,text,jsonb)','execute');").strip()=="f"
            assert sql(f"select has_function_privilege('{role}','renfo_guilds_private.valid_emblem(text,text)','execute');").strip()=="f"
        assert sql("select has_function_privilege('service_role','public.renfo_guild_emblem_command(uuid,text,jsonb)','execute');").strip()=="t"
        assert sql("select relrowsecurity from pg_class where oid='renfo_guilds_private.guilds'::regclass;").strip()=="t"
        print("PASS emblem schema RLS and service-only RPC privileges")
        file, = migrations.glob("*_private_guild_edit_details.sql")
        sql(file.read_text())
        editor="renfo_guild_edit_details"
        ed_owner,ed_admin,ed_member,ed_other=[uid(n) for n in (10,11,12,13)]
        for person in (ed_owner,ed_admin,ed_member,ed_other):
            sql(f"insert into auth.users values('{person}',false);insert into public.profiles(id,username) values('{person}','Fixture editor');")
        edit_gid,other_gid=uid(980),uid(981)
        assert call(ed_owner,"create",{"requestId":edit_gid,"name":"Original","description":"Before","tag":"EDIT","crest":"oak","emblemColor":"forest","emblemShape":"shield"},emblem)["ok"]
        assert call(ed_other,"create",{"requestId":other_gid,"name":"Other","description":"Other before","tag":"DUP1","crest":"moon","emblemColor":"indigo","emblemShape":"circle"},emblem)["ok"]
        sql(f"insert into renfo_guilds_private.members(guild_id,user_id,admin) values('{edit_gid}','{ed_admin}',true),('{edit_gid}','{ed_member}',false),('{edit_gid}','{ed_other}',false);")
        assert call(ed_member,"set_primary",{"guildId":edit_gid,"requestId":uid(982)},identity)["ok"]
        assert call(ed_member,"set_badge_visibility",{"guildId":edit_gid,"visible":True,"requestId":uid(983)},identity)["ok"]
        def edit_snapshot(actor,gid,rid,**changes):
            row=call(actor,"detail",{"guildId":gid},identity)["guild"]
            return {"guildId":gid,"requestId":rid,"name":row["name"],"description":row["description"],"expectedName":row["name"],"expectedDescription":row["description"],**changes}
        def edit_visual(actor,gid,**changes):
            row=call(actor,"detail",{"guildId":gid},identity)["guild"]
            return {"tag":row["tag"],"crest":row["crest"],"emblemColor":row["emblemColor"],"emblemShape":row["emblemShape"],"expectedTag":row["tag"],"expectedCrest":row["crest"],"expectedEmblemColor":row["emblemColor"],"expectedEmblemShape":row["emblemShape"],**changes}
        def raw_edit(gid):
            return sql(f"select row_to_json(x)::text from (select name,description,tag,crest,emblem_color,emblem_shape,tag_changed_at from renfo_guilds_private.guilds where id='{gid}') x;")
        attempted=edit_snapshot(ed_owner,edit_gid,uid(984),name="Should not save",identity=edit_visual(ed_owner,edit_gid,tag="DUP1"))
        before=raw_edit(edit_gid)
        assert call(ed_owner,"edit_guild_details",attempted,editor)=={"error":"tag_rename_wait"}
        assert raw_edit(edit_gid)==before
        sql(f"update renfo_guilds_private.guilds set tag_changed_at=now()-interval '25 hours' where id in ('{edit_gid}','{other_gid}');")
        before=raw_edit(edit_gid)
        assert call(ed_owner,"edit_guild_details",attempted,editor)=={"error":"tag_unavailable"}
        assert raw_edit(edit_gid)==before
        assert call(ed_owner,"edit_guild_details",{**attempted,"name":"I will kill you"},editor)=={"error":"content_rejected"}
        assert raw_edit(edit_gid)==before
        assert sql(f"select count(*) from renfo_guilds_private.receipts where actor_id='{ed_owner}' and request_id='{attempted['requestId']}';").strip()=="0"
        print("PASS unified edit cooldown, collision and content rejection never partially save metadata or receipt")
        first=edit_snapshot(ed_owner,edit_gid,uid(985),name="First",identity=edit_visual(ed_owner,edit_gid,crest="sun",emblemColor="ocean",emblemShape="hexagon"))
        second={**first,"name":"Second","identity":{**first["identity"],"crest":"rose","emblemColor":"crimson","emblemShape":"circle"}}
        r1,r2=together((ed_owner,"edit_guild_details",first,editor),(ed_owner,"edit_guild_details",second,editor))
        once(r1,r2)
        assert (r2 if r1.get("ok") else r1)=={"error":"refresh_required"}
        winner=first if r1.get("ok") else second
        assert call(ed_owner,"edit_guild_details",winner,editor)=={"ok":True,"guildId":edit_gid}
        row=call(ed_owner,"detail",{"guildId":edit_gid},identity)["guild"]
        assert (row["name"],row["crest"],row["emblemColor"],row["emblemShape"])==(winner["name"],winner["identity"]["crest"],winner["identity"]["emblemColor"],winner["identity"]["emblemShape"])
        assert sql(f"select count(*) from renfo_guilds_private.receipts where actor_id='{ed_owner}' and request_id='{first['requestId']}' and args ? 'digest';").strip()=="1"
        print("PASS concurrent unified edit same request ID commits one complete snapshot; exact replay is idempotent")
        owner_edit=edit_snapshot(ed_owner,edit_gid,uid(986),name="Owner changed",identity=edit_visual(ed_owner,edit_gid,crest="stag",emblemColor="slate",emblemShape="shield"))
        admin_edit=edit_snapshot(ed_admin,edit_gid,uid(987),name="Admin changed")
        r1,r2=together((ed_owner,"edit_guild_details",owner_edit,editor),(ed_admin,"edit_guild_details",admin_edit,editor))
        once(r1,r2)
        assert (r2 if r1.get("ok") else r1)=={"error":"refresh_required"}
        saved=call(ed_owner,"detail",{"guildId":edit_gid},identity)["guild"]
        if r1.get("ok"):
            assert (saved["name"],saved["crest"],saved["emblemColor"],saved["emblemShape"])==("Owner changed","stag","slate","shield")
        else:
            assert saved["name"]=="Admin changed" and (saved["crest"],saved["emblemColor"],saved["emblemShape"])==(row["crest"],row["emblemColor"],row["emblemShape"])
        print("PASS concurrent owner identity and admin metadata edit serialize; stale form never overwrites or partially saves")
        before1,before2=raw_edit(edit_gid),raw_edit(other_gid)
        race1=edit_snapshot(ed_owner,edit_gid,uid(988),name="Race one",identity=edit_visual(ed_owner,edit_gid,tag="RACE"))
        race2=edit_snapshot(ed_other,other_gid,uid(989),name="Race two",identity=edit_visual(ed_other,other_gid,tag="RACE"))
        r1,r2=together((ed_owner,"edit_guild_details",race1,editor),(ed_other,"edit_guild_details",race2,editor))
        once(r1,r2)
        assert (r2 if r1.get("ok") else r1)=={"error":"tag_unavailable"}
        assert raw_edit(other_gid if r1.get("ok") else edit_gid)==(before2 if r1.get("ok") else before1)
        assert sql("select count(*) from renfo_guilds_private.guilds where tag='RACE';").strip()=="1"
        print("PASS concurrent unified tag claim has one winner; losing metadata and identity remain exactly unchanged")
        pending_admin=edit_snapshot(ed_admin,edit_gid,uid(990),name="Was admin")
        demote=command(ed_owner,"demote",{"guildId":edit_gid,"targetId":ed_admin,"requestId":uid(991)})
        before=raw_edit(edit_gid)
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,"begin;set role service_role;"+demote+"select pg_sleep(1);commit;")
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline,"editor demotion lock not observed"
                time.sleep(.02)
            late=pool.submit(call,ed_admin,"edit_guild_details",pending_admin,editor)
            assert json.loads(pending.result().strip().splitlines()[0])["ok"]
            assert late.result()=={"error":"unavailable"}
        assert raw_edit(edit_gid)==before
        pending_owner=edit_snapshot(ed_owner,edit_gid,uid(992),name="Was owner",identity=edit_visual(ed_owner,edit_gid,crest="crown"))
        transfer=command(ed_owner,"transfer",{"guildId":edit_gid,"targetId":ed_other,"requestId":uid(993)})
        with ThreadPoolExecutor(max_workers=2) as pool:
            pending=pool.submit(sql,"begin;set role service_role;"+transfer+"select pg_sleep(1);commit;")
            deadline=time.monotonic()+5
            while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                assert time.monotonic()<deadline,"editor transfer lock not observed"
                time.sleep(.02)
            late=pool.submit(call,ed_owner,"edit_guild_details",pending_owner,editor)
            assert json.loads(pending.result().strip().splitlines()[0])["ok"]
            assert late.result()=={"error":"unavailable"}
        assert raw_edit(edit_gid)==before
        print("PASS concurrent demotion and ownership transfer revoke pending unified edit authority before any write")
        new_owner_edit=edit_snapshot(ed_other,edit_gid,uid(994),name="New owner saved",identity=edit_visual(ed_other,edit_gid,crest="moon",emblemColor="amber",emblemShape="circle"))
        r1,r2=together((ed_other,"edit_guild_details",new_owner_edit,editor),(ed_member,"set_badge_visibility",{"guildId":edit_gid,"visible":False,"requestId":uid(995)},identity))
        assert r1["ok"] and r2["ok"]
        assert call(ed_member,"own_badge",{},identity)["badge"] is None
        assert call(ed_member,"list",{},identity)["badgeVisible"] is False
        print("PASS unified owner edit cannot restore concurrently revoked badge visibility")
        for role in ("anon","authenticated"):
            assert sql(f"select has_function_privilege('{role}','public.renfo_guild_edit_details(uuid,text,jsonb)','execute');").strip()=="f"
        assert sql("select has_function_privilege('service_role','public.renfo_guild_edit_details(uuid,text,jsonb)','execute');").strip()=="t"
        assert sql("select relrowsecurity from pg_class where oid='renfo_guilds_private.guilds'::regclass;").strip()=="t"
        print("PASS unified editor remains RLS/private service-only RPC")
        print(sql("select version();").strip())
    finally:
        run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")
