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
        print(sql("select version();").strip())
    finally:
        run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")
