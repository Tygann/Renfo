import { afterEach, expect, test, vi } from "vitest";
import worker from "../../worker.js";
const actor="00000000-0000-4000-8000-000000000001", other="00000000-0000-4000-8000-000000000002";
const env={ SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server" };
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,token="fixture-token")=>new Request("https://renfo.app/api/friends",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`} :{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("Friends route authenticates every operation, ignores spoofed actors, and projects only friend fields", async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({people:[{id:other,username:"Example",status:"friend",email:"never return",location:{latitude:1}}],blocked:[]}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"list"},""),env)).status).toBe(401);
  expect(fetch).not.toHaveBeenCalled();
  const response=await worker.fetch(req({op:"request",username:" Example ",targetId:other,requestId:other,actor:other,location:{latitude:1}}),env);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({people:[{id:other,username:"Example",status:"friend",avatar_url:`/api/avatars/${other}`}],blocked:[]});
  expect(fetch.mock.calls[1][0]).toBe("https://example.invalid/rest/v1/rpc/renfo_friend_command");
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({actor,op:"request",args:{username:"Example",targetId:other,requestId:other}});
});
test("invalid operations and anonymous users never invoke the privileged function, rate limits and errors stay private",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"try_later"})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({details:"private upstream body"},500));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"list"}),env)).status).toBe(401);
  expect((await worker.fetch(req({op:"lookup",username:""}),env)).status).toBe(400);
  expect((await worker.fetch(req({op:"lookup",username:"Example"}),env)).status).toBe(429);
  const response=await worker.fetch(req({op:"list"}),env);
  expect(response.status).toBe(503);
  expect(await response.text()).not.toContain("private upstream");
});

test("receipt cleanup calls only the private fixed-operation RPC", async()=>{
  const {purgeFriendReceipts}=await import("../../domain/friends.js");
  const fetch=vi.fn().mockResolvedValue(new Response(null,{status:204})); vi.stubGlobal("fetch",fetch);
  await purgeFriendReceipts(env);
  expect(fetch.mock.calls[0][0]).toBe("https://example.invalid/rest/v1/rpc/renfo_purge_friend_receipts");
  expect(fetch.mock.calls[0][1].body).toBe("{}");
});

test("maintenance kill switch denies before any privileged RPC, availability returns only boolean",async()=>{
  const fetch=vi.fn().mockImplementation(async()=>json({id:actor})); vi.stubGlobal("fetch",fetch);
  const disabled={...env,RENFO_FRIENDS_ENABLED:"false"};
  expect(await (await worker.fetch(req({op:"availability"}),disabled)).json()).toEqual({enabled:false});
  expect((await worker.fetch(req({op:"list"}),disabled)).status).toBe(403);
  expect(fetch.mock.calls.every(([url])=>url.endsWith("/auth/v1/user"))).toBe(true);
  fetch.mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({enabled:true,internal:"do not leak"}));
  expect(await (await worker.fetch(req({op:"availability"}),env)).json()).toEqual({enabled:true});
});

test("ordinary signed-in accounts are enabled without enrollment, ignoring obsolete pilot flag", async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:other})).mockResolvedValueOnce(json({enabled:true})).mockResolvedValueOnce(json({enabled:true})).mockResolvedValueOnce(json({id:other})).mockResolvedValueOnce(json({people:[],blocked:[]}));
  vi.stubGlobal("fetch",fetch);
  const ordinary={...env,RENFO_FRIENDS_PILOT_ENABLED:"false"};
  expect(await (await worker.fetch(req({op:"availability"}),ordinary)).json()).toEqual({enabled:true,peopleEnabled:true});
  expect(await (await worker.fetch(req({op:"list",actor}),ordinary)).json()).toEqual({people:[],blocked:[]});
  expect(JSON.parse(fetch.mock.calls[4][1].body)).toEqual({actor:other,op:"list",args:{}});
});

test("prefix discovery requires authenticated ordinary identity and sends only a normalized literal username", async()=>{
  const candidate={id:other,username:"Ty_First",status:"none",email:"private",location:{latitude:1},discoverable:true};
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({candidates:[candidate]}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({candidates:[candidate]}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"search",username:"Ty"},""),env)).status).toBe(401);
  expect((await worker.fetch(req({op:"search",username:"Ty"}),env)).status).toBe(401);
  expect((await worker.fetch(req({op:"search",username:""}),env)).status).toBe(400);
  expect((await worker.fetch(req({op:"search",username:"   "}),env)).status).toBe(400);
  expect((await worker.fetch(req({op:"search",username:"ty@example.invalid"}),env)).status).toBe(400);
  expect(fetch.mock.calls.every(([url])=>url.endsWith("/auth/v1/user"))).toBe(true);
  const one=await worker.fetch(req({op:"search",username:" T "}),env);
  expect(one.status).toBe(200);
  expect(await one.json()).toEqual({candidates:[{id:other,username:"Ty_First",status:"none",avatar_url:`/api/avatars/${other}`}]});
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"search",args:{username:"T"}});
  const response=await worker.fetch(req({op:"search",username:"  Ty_  ",actor:other,limit:1000,location:"private"}),env);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({candidates:[{id:other,username:"Ty_First",status:"none",avatar_url:`/api/avatars/${other}`}]});
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"search",args:{username:"Ty_"}});
});

test("prefix result cap and existing actor rate limit fail closed", async()=>{
  const ids=Array.from({length:11},(_,i)=>({id:`00000000-0000-4000-8000-${String(i+10).padStart(12,"0")}`,username:"Example"+i,status:"none"}));
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({candidates:ids}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"try_later"}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"search",username:"E"}),env)).status).toBe(503);
  expect((await worker.fetch(req({op:"search",username:"E"}),env)).status).toBe(429);
});

test("discoverability is private and accepts only the signed-in account's explicit boolean", async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({discoverable:false,internal:"secret"}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({discoverable:true}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({discoverable:false}));
  vi.stubGlobal("fetch",fetch);
  expect(await (await worker.fetch(req({op:"discoverability",actor:other}),env)).json()).toEqual({discoverable:false});
  expect((await worker.fetch(req({op:"set_discoverability",discoverable:"true"}),env)).status).toBe(400);
  expect(await (await worker.fetch(req({op:"set_discoverability",discoverable:true,targetId:other}),env)).json()).toEqual({discoverable:true});
  expect(JSON.parse(fetch.mock.calls[4][1].body)).toEqual({actor,op:"set_discoverability",args:{discoverable:true}});
  expect(await (await worker.fetch(req({op:"set_discoverability",discoverable:false}),env)).json()).toEqual({discoverable:false});
});

test("accepted friend badges are consent-projected only; discovery and pending never receive affiliation",async()=>{
 const friend={id:other,username:"Example",status:"friend"};
 const blocked={id:actor,username:"Blocked",status:"blocked"};
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({people:[friend],blocked:[blocked]}))
 .mockResolvedValueOnce(json({[other]:{tag:"OAK",crest:"oak",guildId:"secret"},[actor]:{tag:"BAD",crest:"moon"}}))
 .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({candidates:[{...friend,status:"none",guildBadge:{tag:"BAD",crest:"oak"}}]}));
 vi.stubGlobal("fetch",fetch);
 const data=await (await worker.fetch(req({op:"list"}),env)).json();
 expect(data.people[0].guildBadge).toEqual({tag:"OAK",crest:"oak",emblemColor:"forest",emblemShape:"shield"});
 expect(data.blocked[0]).not.toHaveProperty("guildBadge");
 expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({actor,targets:[other]});
 const search=await (await worker.fetch(req({op:"search",username:"E"}),env)).json();
 expect(search.candidates[0]).not.toHaveProperty("guildBadge");
 expect(fetch).toHaveBeenCalledTimes(5);
});

test("explicit independent emblem pair stays minimal on accepted friend cards and malformed pair fails closed",async()=>{
 const friend={id:other,username:"Example",status:"friend"};
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({candidate:friend}))
  .mockResolvedValueOnce(json({[other]:{tag:"OAK",crest:"sun",emblemColor:"ocean",emblemShape:"hexagon",guildId:"private",members:[actor]}}))
  .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({people:[friend],blocked:[]}))
  .mockResolvedValueOnce(json({[other]:{tag:"OAK",crest:"sun",emblemColor:"ocean",emblemShape:"bad"}}));
 vi.stubGlobal("fetch",fetch);
 const lookup=await (await worker.fetch(req({op:"lookup",username:"Example"}),env)).json();
 expect(lookup.candidate.guildBadge).toEqual({tag:"OAK",crest:"sun",emblemColor:"ocean",emblemShape:"hexagon"});
 const list=await (await worker.fetch(req({op:"list"}),env)).json();
 expect(list.people[0]).not.toHaveProperty("guildBadge");
});

test("friend link tokens are digested and only a safe preview is projected; no automatic mutation", async()=>{
  const now=new Date().toISOString(), expiry=new Date(Date.now()+300000).toISOString(), token="ab".repeat(16);
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor}))
    .mockResolvedValueOnce(json({candidate:{id:other,username:"Example",status:"none",email:"secret",location:{latitude:1}},expiresAt:expiry,serverNow:now,digest:"secret"}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({people:[],blocked:[]}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"preview_link",linkToken:"not-valid"}),env)).status).toBe(400);
  const response=await worker.fetch(req({op:"preview_link",linkToken:token,actor:other}),env);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({expiresAt:expiry,serverNow:now,candidate:{id:other,username:"Example",status:"none",avatar_url:`/api/avatars/${other}`}});
  const preview=JSON.parse(fetch.mock.calls[2][1].body);
  expect(fetch.mock.calls[2][0]).toContain("renfo_friend_link_command");
  expect(preview).toMatchObject({actor,op:"preview_link",args:{digest:expect.stringMatching(/^[a-f0-9]{64}$/)}});
  expect(JSON.stringify(preview)).not.toContain(token);
  const sent=await worker.fetch(req({op:"request_link",linkToken:token,targetId:other,requestId:other}),env);
  expect(sent.status).toBe(200);
  expect(JSON.parse(fetch.mock.calls[4][1].body)).toEqual({actor,op:"request_link",args:{targetId:other,requestId:other,digest:preview.args.digest}});
});
