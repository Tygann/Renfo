#!/usr/bin/env python3
"""Run the same fully synthetic account-deletion fixture on real PostgreSQL.

Uses a new local, loopback-only temporary cluster. No live connection URL,
credentials, network services or real user records are used.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import socket
import subprocess
import tempfile
from threading import Barrier

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--bin-dir", type=Path, required=True)
parser.add_argument("--sharedir", type=Path)
args = parser.parse_args()
bins = args.bin_dir.resolve()
root = Path(__file__).resolve().parents[1]
migrations = root / "supabase" / "migrations"
fixtures = root / "test" / "fixtures"


def run(program, *argv, input=None):
    return subprocess.run([str(bins / program), *map(str, argv)], input=input,
                          text=True, capture_output=True, timeout=60, check=True).stdout


with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]

with tempfile.TemporaryDirectory(prefix="renfo-account-proof-") as directory:
    base = Path(directory)
    data = base / "data"
    init = ["-D", data, "-A", "trust", "-U", "fixture", "--no-locale", "--encoding=UTF8"]
    if args.sharedir:
        init.extend(["-L", args.sharedir.resolve()])
    run("initdb", *init)
    run("pg_ctl", "-D", data, "-l", base / "server.log",
        "-o", f"-h 127.0.0.1 -p {port} -c unix_socket_directories='' -c max_connections=12 -c shared_buffers=24MB", "-w", "start")

    def sql(query):
        return run("psql", "--no-psqlrc", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
                   "-h", "127.0.0.1", "-p", port, "-U", "fixture", "-d", "postgres", input=query)

    try:
        sql((fixtures / "account-deletion-schema.sql").read_text())
        for suffix in ("_private_friends.sql", "_private_meetup_sharing.sql", "_private_people_sharing.sql", "_private_people_nearby.sql", "_general_social_availability.sql", "_private_friend_discoverability.sql", "_private_guilds.sql", "_guild_moderation.sql", "_private_guild_feed.sql", "_private_guild_events.sql", "_private_guild_identity.sql", "_private_guild_emblem.sql", "_private_guild_edit_details.sql", "_private_guild_directory.sql", "_private_guild_first_primary.sql", "_private_guild_member_titles.sql"):
            migration, = migrations.glob("*" + suffix)
            sql(migration.read_text())
        sql((fixtures / "account-deletion-social.sql").read_text())
        migration, = migrations.glob("*_account_deletion_cleanup.sql")
        sql(migration.read_text())
        sql((fixtures / "account-deletion-proof.sql").read_text())
        print("PASS: real PostgreSQL exact migration, active session authorization, FK order, published schedules, guild/content survival, private media queue, native legacy compatibility")

        # Separate model of two simultaneously authenticated deletion requests:
        # one commit, one denied after the actor's row/session disappear.
        sql("insert into auth.users values(public.fixture_id(6),false); insert into auth.sessions values(public.fixture_id(106),public.fixture_id(6),null);")
        barrier = Barrier(2)

        def delete():
            barrier.wait(timeout=5)
            try:
                result=sql("set role authenticated; select set_config('request.jwt.claims',jsonb_build_object('sub',public.fixture_id(6),'session_id',public.fixture_id(106))::text,false); select public.renfo_account_delete();")
                assert '"ok": true' in result and '"appleRevocationRequired": false' in result
                return "confirmed"
            except subprocess.CalledProcessError as error:
                assert "not_signed_in" in error.stderr, error.stderr
                return "denied"

        with ThreadPoolExecutor(max_workers=2) as pool:
            results=list(pool.map(lambda _:delete(),range(2)))
        assert sorted(results)==["confirmed","denied"],results
        assert sql("select count(*) from renfo_account_private.media_cleanup where actor_id=public.fixture_id(6)")=="1\n"
        print("PASS: simultaneous self-deletion has exactly one confirmation and one durable media task; stale replay fails closed")
    except subprocess.CalledProcessError as error:
        # Only synthetic SQL/error text. No production data is used.
        raise RuntimeError(error.stderr) from error
    finally:
        run("pg_ctl", "-D", data, "-m", "immediate", "-w", "stop")
