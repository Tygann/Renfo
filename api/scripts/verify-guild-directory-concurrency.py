#!/usr/bin/env python3
"""Independent real PostgreSQL guild directory transaction proof, entirely synthetic.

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
               create table public.festivals(id integer primary key,name text,is_published boolean);
               grant select on public.profiles,public.festivals to service_role; grant usage on schema auth to service_role;""")
        for n in range(1,10):
            sql(f"insert into auth.users values('{uid(n)}',false); insert into public.profiles(id,username,role) values('{uid(n)}','Member{n}','user');")
        for suffix in ("_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_guild_feed.sql","_private_guild_events.sql","_private_guild_identity.sql","_private_guild_emblem.sql","_private_guild_edit_details.sql","_private_guild_directory.sql"):
            file,=migrations.glob("*"+suffix);sql(file.read_text())
        a,b,c,d,e,f=[uid(n) for n in range(1,7)];g=uid(100);rpc="renfo_guild_directory_command";old="renfo_guild_identity_command"
        def dircall(actor,op,**kw):return call(actor,op,{"guildId":g,**kw},rpc)
        def oldcall(actor,op,**kw):return call(actor,op,{"guildId":g,**kw},old)
        def params(actor,op,**kw):return (actor,op,{"guildId":g,**kw},rpc)
        def count(table,filter_):return int(sql(f"select count(*) from renfo_guilds_private.{table} where {filter_};").strip())
        assert call(a,"create",{"requestId":g,"name":"Fixture Guild","tag":"FIX1","crest":"oak"},old)["ok"]
        sql(f"insert into renfo_guilds_private.members(guild_id,user_id,admin) values('{g}','{b}',true);")
        assert dircall(a,"set_discoverable",requestId=uid(500),discoverable=True)["ok"]
        same={"requestId":uid(501)};r1,r2=together(params(c,"request",**same),params(c,"request",**same));assert r1==r2=={"ok":True,"guildId":g};assert count("join_requests",f"guild_id='{g}' and applicant_id='{c}'")==1
        print("PASS duplicate retries serialize to one pending request")
        r1,r2=together(params(a,"approve",requestId=uid(502),joinRequestId=uid(501)),params(b,"approve",requestId=uid(503),joinRequestId=uid(501)));once(r1,r2);assert count("members",f"guild_id='{g}' and user_id='{c}'")==1;assert count("join_requests",f"guild_id='{g}' and applicant_id='{c}'")==0
        print("PASS simultaneous manager approvals add one member")
        assert dircall(d,"request",requestId=uid(504))["ok"]
        def locked(first,second):
            with ThreadPoolExecutor(max_workers=2) as pool:
                held=pool.submit(sql,"begin;set role service_role;"+first+"select pg_sleep(1);commit;")
                deadline=time.monotonic()+5
                while int(sql("select count(*) from pg_locks where locktype='advisory' and granted;").strip())<1:
                    assert time.monotonic()<deadline,"lock not observed";time.sleep(.02)
                follower=pool.submit(call,*second);res=held.result();return res,follower.result()
        _,res=locked(command(a,"set_discoverable",{"guildId":g,"requestId":uid(505),"discoverable":False},rpc),params(b,"approve",requestId=uid(506),joinRequestId=uid(504)));assert res=={"error":"unavailable"};assert count("members",f"guild_id='{g}' and user_id='{d}'")==0;assert count("join_requests",f"guild_id='{g}'")==0
        print("PASS unlisting wins against concurrent approval")
        assert dircall(a,"set_discoverable",requestId=uid(507),discoverable=True)["ok"];assert dircall(d,"request",requestId=uid(508))["ok"]
        _,res=locked(command(a,"demote",{"guildId":g,"requestId":uid(509),"targetId":b},old),params(b,"approve",requestId=uid(510),joinRequestId=uid(508)));assert res=={"error":"unavailable"}
        print("PASS demotion wins against concurrent approval")
        # The owner block uses the same exact social pair lock as the real friend command.
        # Insert fixture block as service role, with the real trigger and lock.
        block=f"select pg_advisory_xact_lock(hashtextextended(least('{a}'::uuid,'{d}'::uuid)::text||':'||greatest('{a}'::uuid,'{d}'::uuid)::text,4));insert into renfo_friends_private.blocks values('{a}','{d}');"
        _,res=locked(block,params(a,"approve",requestId=uid(511),joinRequestId=uid(508)));assert res=={"error":"unavailable"};assert count("join_requests",f"guild_id='{g}' and applicant_id='{d}'")==0
        print("PASS owner block revokes pending request before concurrent approval (no lock inversion)")
        sql(f"delete from renfo_friends_private.blocks where actor='{a}' and target='{d}';")
        assert dircall(d,"request",requestId=uid(512))["ok"];assert oldcall(a,"create_link",requestId=uid(513),token=uid(514))["ok"]
        _,res=locked(command(d,"accept_link",{"guildId":g,"requestId":uid(515),"token":uid(514)},old),params(a,"approve",requestId=uid(516),joinRequestId=uid(512)));assert res=={"error":"unavailable"};assert count("members",f"guild_id='{g}' and user_id='{d}'")==1;assert count("join_requests",f"guild_id='{g}' and applicant_id='{d}'")==0
        print("PASS existing invitation path wins, consumes pending without duplicate membership")
        assert dircall(e,"request",requestId=uid(517))["ok"]
        _,res=locked(command(a,"transfer",{"guildId":g,"requestId":uid(518),"targetId":b},old),params(b,"approve",requestId=uid(519),joinRequestId=uid(517)));assert res=={"error":"unavailable"};assert dircall(b,"visibility")=={"discoverable":False}
        print("PASS ownership change atomically unlists and invalidates requests")
        assert dircall(b,"set_discoverable",requestId=uid(520),discoverable=True)["ok"];assert dircall(e,"request",requestId=uid(521))["ok"]
        _,res=locked(command(e,"withdraw",{"guildId":g,"requestId":uid(522),"joinRequestId":uid(521)},rpc),params(b,"approve",requestId=uid(523),joinRequestId=uid(521)));assert res=={"error":"unavailable"}
        print("PASS withdrawal wins against concurrent approval")
        # The atomic editor migration precedes the directory migration. A full
        # rename/identity update preserves explicit visibility and pending ID.
        assert dircall(f,"request",requestId=uid(524))["ok"]
        sql(f"update renfo_guilds_private.guilds set tag_changed_at=now()-interval '25 hours' where id='{g}';")
        edit={"guildId":g,"requestId":uid(525),"expectedName":"Fixture Guild","expectedDescription":"","name":"Renamed Fixture","description":"Atomic details","identity":{"tag":"NEXT","crest":"sun","emblemColor":"ocean","emblemShape":"circle","expectedTag":"FIX1","expectedCrest":"oak","expectedEmblemColor":"forest","expectedEmblemShape":"shield"}}
        editor="renfo_guild_edit_details"
        held,res=locked(command(b,"edit_guild_details",edit,editor),params(b,"approve",requestId=uid(526),joinRequestId=uid(524)))
        assert json.loads(held.strip().splitlines()[0])["ok"] and res["ok"]
        assert count("members",f"guild_id='{g}' and user_id='{f}'")==1
        assert dircall(b,"visibility")=={"discoverable":True}
        found=call(e,"search",{"query":"next"},rpc)["items"];assert len(found)==1 and found[0]["tag"]=="NEXT" and found[0]["name"]=="Renamed Fixture" and found[0]["emblemColor"]=="ocean"
        print("PASS atomic editor/approval serialization updates directory name/tag/emblem and retains opt-in")
        assert dircall(e,"request",requestId=uid(527))["ok"]
        edit2={"guildId":g,"requestId":uid(528),"expectedName":"Renamed Fixture","expectedDescription":"Atomic details","name":"Second Name","description":"Changed"}
        held,res=locked(command(b,"edit_guild_details",edit2,editor),params(b,"set_discoverable",requestId=uid(529),discoverable=False))
        assert json.loads(held.strip().splitlines()[0])["ok"] and res["ok"]
        assert call(e,"search",{"query":"second"},rpc)["items"]==[] and count("join_requests",f"guild_id='{g}'")==0
        assert dircall(b,"set_discoverable",requestId=uid(530),discoverable=True)["ok"]
        detail=dircall(e,"detail");assert detail["guild"]["name"]=="Second Name" and detail["guild"]["description"]=="Changed" and detail["guild"]["tag"]=="NEXT" and detail["joinRequestId"] is None
        print("PASS atomic editor/opt-out serialization unlists and clears pending; explicit re-opt-in reflects exact complete edit")
        for role in ("anon","authenticated"):
            assert sql(f"select has_function_privilege('{role}','public.renfo_guild_directory_command(uuid,text,jsonb)','execute');").strip()=="f"
            for table in ("join_requests","directory_hidden","directory_quota"):
                assert sql(f"select has_table_privilege('{role}','renfo_guilds_private.{table}','select');").strip()=="f"
        print("PASS service-only RPC and private tables")
        print(sql("select version();").strip())
    finally:
        run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")
