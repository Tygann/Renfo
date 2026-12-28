import { afterEach, expect, test, vi } from "vitest";
import worker from "../../worker.js";
const actor="00000000-0000-4000-8000-000000000001", peer="00000000-0000-4000-8000-000000000002", revision="00000000-0000-4000-8000-000000000003";
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,endpoint="people",token="fixture-token")=>new Request(`https://renfo.app/api/${endpoint}`,{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("People requires authenticated identity, ignores spoofed actor, rejects precise or stale samples, projects no internal data",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({serverNow:"2026-12-27T00:00:00Z",members:[{id:peer,alias:"Friend",revision,sharing:false,location:{latitude:31.123,longitude:-98.123,expiresAt:"2026-12-27T00:00:20Z"},email:"secret",grantUntil:null,leaseUntil:null}]}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"state"},"people",""),env)).status).toBe(401);
  expect(fetch).not.toHaveBeenCalled();
  const base={op:"location",targetId:peer,revision,latitude:31.123,longitude:-98.123,ageMs:0};
  expect((await worker.fetch(req({...base,latitude:31.1234}),env)).status).toBe(400);
  expect((await worker.fetch(req({...base,ageMs:10001}),env)).status).toBe(400);
  const res=await worker.fetch(req({...base,actor:peer,extra:"secret"}),env);
  expect(res.status).toBe(200);expect(res.headers.get("cache-control")).toBe("no-store");
  const body=await res.json();expect(body.members[0]).toMatchObject({id:peer,revision,location:null,sharing:false});
  expect(JSON.stringify(body)).not.toContain("secret");
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({actor,op:"location",args:{targetId:peer,revision,latitude:31.123,longitude:-98.123,ageMs:0}});
});
test("maintenance switch rejects all People operations; capability probe is fail closed without hiding existing Friends",async()=>{
  let fetch=vi.fn().mockImplementation(async()=>json({id:actor}));vi.stubGlobal("fetch",fetch);
  const disabled={...env,RENFO_FRIENDS_ENABLED:"false"};
  for(const op of ["state","start","location","stop","stop_all","nearby_start","nearby_state","nearby_stop"])expect((await worker.fetch(req({op}),disabled)).status).toBe(403);
  expect(fetch.mock.calls.every(([url])=>url.endsWith("/auth/v1/user"))).toBe(true);
  fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({enabled:true})).mockResolvedValueOnce(json({},404));vi.stubGlobal("fetch",fetch);
  expect(await (await worker.fetch(req({op:"availability"},"friends"),env)).json()).toEqual({enabled:true});
  fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({enabled:true})).mockResolvedValueOnce(json({enabled:true}));vi.stubGlobal("fetch",fetch);
  expect(await (await worker.fetch(req({op:"availability"},"friends"),env)).json()).toEqual({enabled:true,peopleEnabled:true});
});
test("party preview hashes invite token, returns only recipient-authorized non-location members, no join RPC",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:revision,name:"Faire",inviteId:peer,expiresAt:"2026-12-27T00:10:00Z",serverNow:"2026-12-27T00:00:00Z",members:[{id:peer,alias:"Friend",avatar_url:`/api/avatars/${peer}`,sharing:true,location:{latitude:1,longitude:2},token:"private"}]}));vi.stubGlobal("fetch",fetch);
  const token="b".repeat(32),res=await worker.fetch(req({op:"preview",inviteToken:token,actor:peer},"meetups"),env);
  expect(res.status).toBe(200);expect(res.headers.get("cache-control")).toBe("no-store");
  const body=await res.json();expect(body.members).toEqual([{id:peer,alias:"Friend",avatar_url:`/api/avatars/${peer}`,sharing:false,location:null}]);
  expect(fetch.mock.calls[1][0]).toContain("renfo_meetup_preview");
  const args=JSON.parse(fetch.mock.calls[1][1].body);
  expect(args.actor).toBe(actor);expect(args.args.digest).toMatch(/^[0-9a-f]{64}$/);expect(JSON.stringify(args)).not.toContain(token);
  expect(JSON.stringify(body)).not.toContain("private");
});

test("direct Nearby projects only requested peer token, validates pair revisions and bounded token, preserves ordinary snapshot privacy",async()=>{
  const body={op:"nearby_start",targetId:peer,revision,nearbyRevision:revision,token:"QUJD"};
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({token:"REVG",serverNow:"2026-12-27T00:00:00Z",expiresAt:"2026-12-27T00:00:20Z",email:"private"}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({...body,token:"invalid token"}),env)).status).toBe(400);
  expect((await worker.fetch(req({...body,nearbyRevision:"invalid"}),env)).status).toBe(400);
  const res=await worker.fetch(req({...body,actor:peer}),env);
  expect(res.status).toBe(200);expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toEqual({token:"REVG",serverNow:"2026-12-27T00:00:00Z",expiresAt:"2026-12-27T00:00:20Z"});
  expect(fetch.mock.calls[3][0]).toContain("renfo_people_nearby_command");
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({actor,op:"nearby_start",args:{targetId:peer,revision,nearbyRevision:revision,token:"QUJD"}});
});

test("ordinary signed-in user gets no locations until consent, and Nearby accepts bounded real token size", async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({serverNow:"2026-12-27T00:00:00Z",members:[]})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({token:null,serverNow:"2026-12-27T00:00:00Z",expiresAt:null}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"state"}),env)).status).toBe(401);
  expect(await (await worker.fetch(req({op:"state"}),env)).json()).toEqual({serverNow:"2026-12-27T00:00:00Z",members:[]});
  const token="QUJD".repeat(1024);
  const result=await worker.fetch(req({op:"nearby_start",targetId:peer,revision,nearbyRevision:revision,token}),env);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual({token:null,serverNow:"2026-12-27T00:00:00Z",expiresAt:null});
  expect(JSON.parse(fetch.mock.calls[4][1].body).args.token).toBe(token);
});
