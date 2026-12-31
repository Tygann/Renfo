#!/usr/bin/env python3
"""Independent real PostgreSQL Guild member title proof, entirely synthetic.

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
        for n in range(1,65):
            sql(f"insert into auth.users values('{uid(n)}',{'true' if n==6 else 'false'}); insert into public.profiles(id,username,role) values('{uid(n)}','Member{n}','user');")
        for suffix in ("_private_friends.sql","_private_meetup_sharing.sql","_private_people_sharing.sql","_private_people_nearby.sql","_general_social_availability.sql","_private_friend_discoverability.sql","_private_guilds.sql","_guild_moderation.sql","_private_guild_feed.sql","_private_guild_events.sql","_private_guild_identity.sql","_private_guild_emblem.sql","_private_guild_edit_details.sql","_private_guild_directory.sql","_private_guild_first_primary.sql"):
            file,=migrations.glob("*"+suffix);sql(file.read_text())
        a,b,c,d,e,anon=[uid(n) for n in range(1,7)]
        g,h=uid(100),uid(101)
        ident="renfo_guild_identity_command"; title_rpc="renfo_guild_member_titles"
        assert call(a,"create",{"requestId":g,"name":"Fixture Guild","tag":"FIX1","crest":"oak"},ident)["ok"]
        assert call(d,"create",{"requestId":h,"name":"Other Guild","tag":"FIX2","crest":"moon"},ident)["ok"]
        sql(f"insert into renfo_guilds_private.members(guild_id,user_id,admin) values('{g}','{b}',true),('{g}','{c}',false),('{h}','{c}',false);")
        sql(f"insert into renfo_guilds_private.invites(guild_id,target_id,sender_id,expires_at) values('{g}','{e}','{a}',now()+interval '1 day');")
        baseline=call(a,"detail",{"guildId":g},ident)
        migration,=migrations.glob("*_private_guild_member_titles.sql")
        sql(migration.read_text())
        def detail(actor, **extra):
            return call(actor,"detail",{"guildId":g,**extra},title_rpc)
        def payload(target,value,expected=None,request=200):
            return {"guildId":g,"targetId":target,"requestId":uid(request),"title":value,"expectedTitle":expected}
        def set_title(actor,target,value,expected=None,request=200):
            return call(actor,"set_member_title",payload(target,value,expected,request),title_rpc)
        def member(actor,target):
            return next(m for m in detail(actor)["members"] if m["id"]==target)
        def reset_quota(actor):
            sql(f"delete from renfo_guilds_private.quota where actor_id='{actor}';")
        def exact_error(actor,target,value,expected,request,error):
            before=sql(f"select title from renfo_guilds_private.members where guild_id='{g}' and user_id='{target}'")
            result=set_title(actor,target,value,expected,request)
            assert result=={"error":error},result
            assert sql(f"select title from renfo_guilds_private.members where guild_id='{g}' and user_id='{target}'")==before
        assert detail(a)==baseline
        assert call(a,"detail",{"guildId":g},ident)==baseline
        assert detail(d)=={"error":"unavailable"} and detail(e)=={"error":"unavailable"}
        assert detail(anon)=={"error":"not_signed_in"}
        assert "title" not in detail(a)["pendingInvites"][0]
        assert set_title(a,c," King’s Hand ",request=200)=={"ok":True,"guildId":g}
        assert set_title(a,c,"King’s Hand",request=200)=={"ok":True,"guildId":g}
        assert member(a,c)["title"]=="King’s Hand" and member(b,c)["title"]=="King’s Hand" and member(c,c)["title"]=="King’s Hand"
        assert set_title(a,a,"Owner",request=201)["ok"]
        assert member(a,a)["role"]=="owner" and member(a,a)["title"]=="Owner"
        assert "title" not in call(a,"detail",{"guildId":g},ident)["members"][0]
        assert "title" not in call(a,"list",{},ident)["guilds"][0]
        assert "title" not in call(c,"detail",{"guildId":h},title_rpc)["members"][0]
        assert sql(f"select (args ? 'digest') and not (args ? 'title') from renfo_guilds_private.receipts where actor_id='{a}' and request_id='{uid(200)}'").strip()=="t"
        print("PASS additive migration, owner/self title, canonical retry, private member-only projection, old read compatibility")
        for actor in [b,c,d,e]:exact_error(actor,c,"No authority","King’s Hand",202,"unavailable")
        exact_error(anon,c,"anonymous","King’s Hand",203,"not_signed_in")
        exact_error(a,e,"Not joined",None,204,"unavailable")
        exact_error(a,c,"Changed retry","King’s Hand",200,"refresh_required")
        exact_error(a,c,"Stale",None,205,"refresh_required")
        for idx,title in enumerate(["x"*25,"👑"*25,"a\u200b","a\u202e","\n","a\u0085","a\u2028"],210):
            assert set_title(a,c,title,"King’s Hand",idx).get("error") in ("invalid_request","content_rejected")
            assert member(a,c)["title"]=="King’s Hand"
        exact_error(a,c,"I will kill you","King’s Hand",220,"content_rejected")
        exact_error(a,c,"Valid"," ",221,"invalid_request")
        assert call(a,"set_member_title",{**payload(c,"Owner","King’s Hand",222),"role":"owner"},title_rpc)=={"error":"invalid_request"}
        assert set_title(a,c,"Owner","King’s Hand",223)["ok"]
        assert member(a,c)["role"]=="member" and member(a,c)["title"]=="Owner"
        assert set_title(a,c,"\u00a0\u2003","Owner",224)["ok"]
        assert "title" not in member(a,c)
        assert set_title(a,c,"👑"*24,None,225)["ok"]
        assert member(a,c)["title"]=="👑"*24
        print("PASS admin/member/outsider/invite/anonymous denied, conflict, validation, community filter, cosmetic role and clear")
        reset_quota(a)
        # Two concurrent requests with the same expected snapshot: one commit,
        # one stale conflict, never last-writer-wins.
        results=together((a,"set_member_title",payload(c,"One","👑"*24,230),title_rpc),(a,"set_member_title",payload(c,"Two","👑"*24,231),title_rpc))
        once(*results);assert sum(r.get("error")=="refresh_required" for r in results)==1
        selected=member(a,c)["title"];success=230 if selected=="One" else 231
        sql(f"insert into renfo_friends_private.blocks(actor,target) values('{a}','{c}');")
        assert not any(m["id"]==c for m in detail(a)["members"])
        assert set_title(a,c,selected,"👑"*24,success)=={"error":"unavailable"}
        sql(f"delete from renfo_friends_private.blocks where actor='{a}' and target='{c}';")
        # Existing quota and role/ownership semantics remain authoritative.
        sql(f"insert into renfo_guilds_private.quota values('{a}',30,now()+interval '15 minutes') on conflict(actor_id) do update set attempts=30,until_at=excluded.until_at;")
        exact_error(a,c,"Throttled",selected,232,"try_later");reset_quota(a)
        assert call(a,"transfer",{"guildId":g,"targetId":b,"requestId":uid(233)},ident)["ok"]
        assert set_title(a,c,selected,"👑"*24,success)=={"error":"unavailable"}
        assert set_title(b,c,None,selected,234)["ok"]
        assert "title" not in member(b,c)
        assert set_title(b,c,"Scout",None,235)["ok"]
        assert call(b,"remove",{"guildId":g,"targetId":c,"requestId":uid(236)},ident)["ok"]
        assert set_title(b,c,"Scout",None,235)=={"error":"unavailable"}
        sql(f"insert into renfo_guilds_private.members(guild_id,user_id) values('{g}','{c}');")
        assert "title" not in member(b,c)
        print("PASS concurrent optimistic writes, block privacy, quota, ownership transfer/revoked receipt, rejoin title cleared")
        # Verify bounded pagination, never enrich a hidden or different-guild
        # member, and grants/RLS remain closed to client roles.
        for n in range(7,64):
            sql(f"insert into renfo_guilds_private.members(guild_id,user_id) values('{g}','{uid(n)}');")
        reset_quota(b);assert set_title(b,uid(63),"Far page",None,240)["ok"]
        first=detail(b);assert len(first["members"])==50 and first["hasMoreMembers"]
        assert all(m.get("title")!="Far page" for m in first["members"])
        second=detail(b,after=first["members"][-1]["id"]);assert any(m.get("title")=="Far page" and m["id"]==uid(63) for m in second["members"])
        for role in ["anon","authenticated"]:
            assert sql(f"select has_function_privilege('{role}','public.renfo_guild_member_titles(uuid,text,jsonb)','execute')").strip()=="f"
            assert sql(f"select has_table_privilege('{role}','renfo_guilds_private.members','select')").strip()=="f"
        assert sql("select relrowsecurity from pg_class where oid='renfo_guilds_private.members'::regclass").strip()=="t"
        assert sql("select prosecdef from pg_proc where oid='public.renfo_guild_member_titles(uuid,text,jsonb)'::regprocedure").strip()=="f"
        print("PASS bounded pagination, private table grants, RLS and security-invoker RPC")
    finally:
        run("pg_ctl","-D",data,"-m","immediate","-w","stop")
