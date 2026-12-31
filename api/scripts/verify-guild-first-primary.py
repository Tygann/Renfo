#!/usr/bin/env python3
"""Independent real PostgreSQL first Guild primary membership proof, entirely synthetic.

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
        a,b,c,d,e,f,h,i,j=[uid(n) for n in range(1,10)]
        g=uid(100); other=uid(101)
        ident="renfo_guild_identity_command"
        directory="renfo_guild_directory_command"
        def create(user,guild,name,tag):
            return call(user,"create",{"requestId":guild,"name":name,"tag":tag,"crest":"oak"},ident)
        def primary(user):
            result=call(user,"list",{},ident)
            return result.get("primaryGuildId"),result.get("badgeVisible")
        def visible_badge(user):
            return call(user,"own_badge",{},ident)["badge"]
        # Existing member before migration (including explicit visible/cleared)
        # remains untouched, not retroactively selected.
        assert create(a,g,"Fixture Guild","FIX1")["ok"]
        assert create(b,other,"Other Guild","FIX2")["ok"]
        assert call(a,"set_primary",{"requestId":uid(201),"guildId":g},ident)["ok"]
        assert call(a,"set_badge_visibility",{"requestId":uid(202),"guildId":g,"visible":True},ident)["ok"]
        migration,=migrations.glob("*_private_guild_first_primary.sql")
        sql(migration.read_text())
        assert primary(a)==(g,True)
        assert primary(b)==(None,False)
        # Legacy create path still performs the insert/trigger atomically.
        new=uid(102)
        assert call(c,"create",{"requestId":new,"name":"New Guild"})["ok"]
        assert primary(c)==(new,False); assert visible_badge(c) is None
        print("PASS legacy create selects first primary; no implicit badge, no backfill")
        # Code and direct invite acceptance on different users.
        token=uid(301)
        assert call(a,"create_link",{"requestId":uid(302),"guildId":g,"token":token},ident)["ok"]
        cmd={"requestId":uid(303),"guildId":g,"token":token}
        assert call(d,"accept_link",cmd,ident)["ok"]
        assert call(d,"accept_link",cmd,ident)["ok"]; assert primary(d)==(g,False)
        sql(f"insert into renfo_friends_private.edges(low_id,high_id,requester,accepted) values('{a}','{e}','{a}',true);")
        assert call(a,"invite",{"requestId":uid(304),"guildId":g,"targetId":e},ident)["ok"]
        assert call(e,"accept",{"requestId":uid(305),"guildId":g},ident)["ok"]
        assert primary(e)==(g,False)
        print("PASS legacy code and direct invitation; exact receipt retry stays private")
        # Directory approval with no prior membership.
        assert call(a,"set_discoverable",{"requestId":uid(306),"guildId":g,"discoverable":True},directory)["ok"]
        assert call(f,"request",{"requestId":uid(307),"guildId":g},directory)["ok"]
        assert primary(f)==(None,False)
        assert call(a,"approve",{"requestId":uid(308),"guildId":g,"joinRequestId":uid(307)},directory)["ok"]
        assert primary(f)==(g,False); assert visible_badge(f) is None
        print("PASS directory request is not membership; approval selects first primary privately")
        # Two distinct managers approve distinct guilds concurrently for same applicant.
        assert call(b,"set_discoverable",{"requestId":uid(401),"guildId":other,"discoverable":True},directory)["ok"]
        assert call(h,"request",{"requestId":uid(402),"guildId":g},directory)["ok"]
        assert call(h,"request",{"requestId":uid(403),"guildId":other},directory)["ok"]
        r1,r2=together((a,"approve",{"requestId":uid(404),"guildId":g,"joinRequestId":uid(402)},directory),
                       (b,"approve",{"requestId":uid(405),"guildId":other,"joinRequestId":uid(403)},directory))
        assert r1.get("ok") and r2.get("ok"),(r1,r2)
        selected,shown=primary(h)
        assert selected in (g,other) and not shown
        assert sql(f"select count(*) from renfo_guilds_private.first_membership_seen where user_id='{h}'").strip()=="1"
        # Prove a first writer that rolls back cannot reserve the one-time
        # marker or primary. Hold its transaction open while another writer
        # tries a different guild; the successful insert must win after rollback.
        stmt = f"set role service_role; insert into renfo_guilds_private.members(guild_id,user_id) values('{g}','{i}');"
        args_psql = [str(bin_dir / "psql"), "--no-psqlrc", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
                     "-h", "127.0.0.1", "-p", str(port), "-U", "fixture", "-d", "postgres"]
        p1 = subprocess.Popen(args_psql, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            p1.stdin.write("begin;" + stmt + "select 'marker-held';\n")
            p1.stdin.flush()
            assert p1.stdout.readline().strip() == "marker-held"
            with ThreadPoolExecutor(max_workers=1) as pool:
                writer = pool.submit(sql, f"set role service_role; insert into renfo_guilds_private.members(guild_id,user_id) values('{other}','{i}');")
                time.sleep(0.2)
                assert not writer.done(), "competing writer must wait for marker"
                p1.stdin.write("rollback;\n")
                p1.stdin.close()
                assert writer.result(timeout=10) == ""
            assert p1.wait(timeout=10) == 0
            assert primary(i)==(other,False)
            assert sql(f"select count(*) from renfo_guilds_private.members where user_id='{i}'").strip()=="1"
        finally:
            if p1.poll() is None:
                p1.kill()
                p1.wait(timeout=10)
        print("PASS aborted first insertion rolls back marker and primary; waiting writer wins")
        # Clear and leave both, then rejoin: no selection restored.
        assert call(h,"set_primary",{"requestId":uid(406)},ident)["ok"]
        for k,gid in enumerate([g,other]):
            assert call(h,"leave",{"requestId":uid(407+k),"guildId":gid},ident)["ok"]
        assert call(h,"request",{"requestId":uid(409),"guildId":g},directory)["ok"]
        assert call(a,"approve",{"requestId":uid(410),"guildId":g,"joinRequestId":uid(409)},directory)["ok"]
        assert primary(h)==(None,False)
        print("PASS concurrent distinct approvals choose one; explicit clear, leave and rejoin retained")
        # Existing user without a primary remains untouched by later membership.
        assert call(b,"request",{"requestId":uid(411),"guildId":g},directory)["ok"]
        assert call(a,"approve",{"requestId":uid(412),"guildId":g,"joinRequestId":uid(411)},directory)["ok"]
        assert primary(b)==(None,False)
        # Direct auth roles cannot read private marker or call private trigger.
        assert sql("select has_table_privilege('authenticated','renfo_guilds_private.first_membership_seen','select');").strip()=="f"
        assert sql("select has_table_privilege('anon','renfo_guilds_private.first_membership_seen','insert');").strip()=="f"
        assert sql("select has_function_privilege('authenticated','renfo_guilds_private.assign_first_primary()','execute');").strip()=="f"
        assert sql("select has_function_privilege('anon','renfo_guilds_private.assign_first_primary()','execute');").strip()=="f"
        assert sql("select has_function_privilege('service_role','renfo_guilds_private.assign_first_primary()','execute');").strip()=="t"
        assert sql("select has_table_privilege('service_role','renfo_guilds_private.first_membership_seen','select') and has_table_privilege('service_role','renfo_guilds_private.first_membership_seen','insert');").strip()=="t"
        assert sql("select not has_table_privilege('service_role','renfo_guilds_private.first_membership_seen','update') and not has_table_privilege('service_role','renfo_guilds_private.first_membership_seen','delete');").strip()=="t"
        assert sql("select relrowsecurity from pg_class where oid='renfo_guilds_private.first_membership_seen'::regclass;").strip()=="t"
        assert sql("select not prosecdef and 'search_path=\"\"' = any(proconfig) from pg_proc where oid='renfo_guilds_private.assign_first_primary()'::regprocedure;").strip()=="t"
        sql(f"delete from auth.users where id='{h}'")
        assert sql(f"select count(*) from renfo_guilds_private.first_membership_seen where user_id='{h}'").strip()=="0"
        print("PASS existing clear retained; marker inaccessible and cascades on account deletion")
    finally:
        run("pg_ctl","-D",data,"-m","fast","-w","stop")
