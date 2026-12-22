"""Opt-in staging of a frozen private Renfo fixture; no user or app API access."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import secrets
import shutil
import stat
import tempfile
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request
import zipfile
import os
from marketing_r2 import get_fixture

NAME = re.compile(r"(marketing-(?:published-catalog|published-crest-[1-9][0-9]{0,4}|trf-(?:seasons|days|weather)))\.dataset/(Contents\.json|data\.(?:json|img))\Z")
MAX_BYTES = 32_000_000
MAX_MEMBER = 8_000_000
REQUIRED = {"marketing-published-catalog","marketing-trf-seasons","marketing-trf-days","marketing-trf-weather",
            *(f"marketing-published-crest-{n}" for n in (1,2,23,37))}

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def fetch(url):
    if not url:
        raise ValueError("No private fixture URL configured")
    u=urlsplit(url)
    if (u.scheme!="https" or not u.hostname or u.username or u.password or u.fragment
            or not u.query or u.port not in (None,443)):
        raise ValueError("Expected a scoped signed HTTPS fixture URL")
    try:
        with build_opener(NoRedirect()).open(Request(url,method="GET"),timeout=35) as r:
            return r.read(MAX_BYTES+1)
    except (URLError, OSError):
        raise ValueError("Private fixture download failed; URL not shown") from None

def records(data, sha):
    if len(data)>MAX_BYTES or not re.fullmatch(r"[0-9a-f]{64}",sha or "") or not secrets.compare_digest(hashlib.sha256(data).hexdigest(),sha):
        raise ValueError("Private fixture input failed SHA-256 or size check")
    out={}
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        members=z.infolist()
        if not members or len(members)>160 or sum(m.file_size for m in members)>MAX_BYTES:
            raise ValueError("Private fixture archive exceeds its member/expansion cap")
        for member in members:
            m=NAME.fullmatch(member.filename)
            if not m or member.is_dir() or member.file_size>MAX_MEMBER or stat.S_ISLNK(member.external_attr>>16):
                raise ValueError("Unexpected member in private fixture ZIP")
            tag,name=m.groups()
            batch=out.setdefault(tag,{})
            if name in batch: raise ValueError("Duplicate fixture member")
            batch[name]=z.read(member)
        if sum(len(v) for vals in out.values() for v in vals.values())>MAX_BYTES:
            raise ValueError("Private fixture archive expanded beyond its cap")
    if not REQUIRED.issubset(out):
        raise ValueError("Private fixture lacks required catalog, Texas data or public logos")
    for tag,batch in out.items():
        is_logo="-crest-" in tag
        ext="img" if is_logo else "json"
        if set(batch)!={"Contents.json",f"data.{ext}"}:
            raise ValueError("Missing or unexpected fixture data file")
        manifest=json.loads(batch["Contents.json"])
        if manifest.get("data")!=[{"filename":f"data.{ext}","idiom":"universal"}]:
            raise ValueError("Invalid Xcode dataset manifest")
        payload=batch[f"data.{ext}"]
        if is_logo:
            if not (payload.startswith(b"\x89PNG\r\n\x1a\n") or payload.startswith(b"\xff\xd8") or payload[8:12]==b"WEBP"):
                raise ValueError("Invalid public venue logo encoding")
        elif not isinstance(json.loads(payload),list if tag.endswith("catalog") else dict):
            raise ValueError("Invalid catalog or native details fixture schema")
    return out

def stage_bytes(data,sha,root):
    out=records(data,sha)
    if any((root/f"{name}.dataset").exists() for name in out):
        raise ValueError("Use a clean isolated checkout; fixture destination exists")
    with tempfile.TemporaryDirectory(dir=root) as t:
        staging=Path(t)
        for name,batch in out.items():
            folder=staging/f"{name}.dataset"; folder.mkdir()
            for filename,contents in batch.items(): (folder/filename).write_bytes(contents)
        for folder in sorted(staging.iterdir()): shutil.move(folder,root)
    return len(out)

def stage(zip_path,sha,root):
    with zip_path.open("rb") as f: return stage_bytes(f.read(MAX_BYTES+1),sha,root)

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("catalog",type=Path)
    p.add_argument("--file",type=Path,help="Local private ZIP; by default use the secret environment URL")
    a=p.parse_args()
    expected=os.environ.get("RENFO_CAPTURE_FIXTURE_SHA256")
    try:
        url=os.environ.pop("RENFO_CAPTURE_FIXTURE_URL","")
        n=stage(a.file,expected,a.catalog) if a.file else stage_bytes(fetch(url) if url else get_fixture("renfo",expected,MAX_BYTES),expected,a.catalog)
    except (ValueError,OSError,KeyError,zipfile.BadZipFile):
        p.exit(65,"Renfo fixture rejected: confirm the private, pinned ZIP and clean catalog. No URL or fixture data written to logs.\n")
    print(f"Staged {n} verified private Renfo fixtures.")

if __name__=="__main__": main()
