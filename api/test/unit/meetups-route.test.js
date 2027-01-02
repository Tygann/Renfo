import { afterEach,expect,test,vi } from "vitest";
import worker from "../../worker.js";
const actor="00000000-0000-4000-8000-000000000001", groupId="00000000-0000-4000-8000-000000000002", revision="00000000-0000-4000-8000-000000000003";
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,token="fixture-token")=>new Request("https://renfo.app/api/meetups",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`} :{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("meetup route never accepts precise GPS, spoofed identity or direct peer token in generic output",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:groupId,name:"Faire",memberId:actor,isOwner:false,revision,nearbyRevision:revision,expiresAt:"2027-01-01T00:00:00Z",serverNow:"2026-12-31T23:00:00Z",leaseUntil:null,members:[],token:"unrequested-secret",email:"private"}));vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"location",groupId,revision,latitude:31.123456,longitude:-98.123,ageMs:0}),env)).status).toBe(400);
  const response=await worker.fetch(req({op:"location",groupId,revision,latitude:31.123,longitude:-98.123,ageMs:10,actor:"spoofed",extra:"not accepted"}),env);
  expect(response.status).toBe(200);expect(response.headers.get("Cache-Control")).toBe("no-store");
  const body=await response.json();expect(body).not.toHaveProperty("token");expect(body).not.toHaveProperty("email");
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({actor,op:"location",args:{groupId,revision,latitude:31.123,longitude:-98.123,ageMs:10}});
});
test("invite token is digested, no anonymous RPC, compatibility errors never expose upstream content",async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"invite_unavailable"}));vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"list"},""),env)).status).toBe(401);
  const token="1".repeat(32);const response=await worker.fetch(req({op:"join",inviteToken:token}),env);
  expect(response.status).toBe(404);expect(await response.text()).not.toContain(token);
  const args=JSON.parse(fetch.mock.calls[1][1].body).args;expect(args.digest).toMatch(/^[a-f0-9]{64}$/);expect(JSON.stringify(args)).not.toContain(token);
});

test("the explicit maintenance switch stops meetup reads and writes before privileged RPCs", async()=>{
  const fetch=vi.fn().mockImplementation(async()=>json({id:actor}));vi.stubGlobal("fetch",fetch);
  const disabled={...env,RENFO_FRIENDS_ENABLED:"false"};
  for(const body of [{op:"list"},{op:"location",groupId,revision,latitude:31.123,longitude:-98.123,ageMs:0}]) expect((await worker.fetch(req(body),disabled)).status).toBe(403);
  expect(fetch.mock.calls.every(([url])=>url.endsWith("/auth/v1/user"))).toBe(true);
});

test("ordinary signed-in users may list parties but anonymous accounts cannot access any private RPC", async()=>{
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({groups:[],invitations:[],serverNow:"2026-12-28T00:00:00Z"})); vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(req({op:"list"}),env)).status).toBe(401);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await (await worker.fetch(req({op:"list",actor:groupId}),env)).json()).toEqual({groups:[],invitations:[],serverNow:"2026-12-28T00:00:00Z"});
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({actor,op:"list",args:{}});
});

test("rendezvous is a separate bounded manual point, arrival cannot spoof another member or location",async()=>{
 const now=new Date().toISOString(),expiresAt=new Date(Date.now()+300000).toISOString();
 const safe={groupId,memberId:actor,isOwner:true,meetingRevision:revision,arrivalRevision:revision,serverNow:now,expiresAt,rendezvous:{label:"Gate",latitude:31.12345,longitude:-98.54321},members:[{id:actor,alias:"Owner",arrived:true}]};
 const upstream={...safe,email:"private",members:[{...safe.members[0],location:{latitude:1},email:"private"}],rendezvous:{...safe.rendezvous,personalLocation:"private"}};
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json(upstream)).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json(upstream));vi.stubGlobal("fetch",fetch);
 const point={op:"set_rendezvous",groupId,expectedMeetingRevision:revision,label:" Gate ",latitude:31.12345,longitude:-98.54321};
 expect((await worker.fetch(req({...point,latitude:31.123456}),env)).status).toBe(400);
 const response=await worker.fetch(req({...point,actor:groupId,targetId:groupId}),env);
 expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("no-store");
 expect(await response.json()).toEqual(safe);
 expect(fetch.mock.calls[2][0]).toContain("renfo_party_coordination_command");
 expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({actor,op:"set_rendezvous",args:{groupId,expectedMeetingRevision:revision,label:"Gate",latitude:31.12345,longitude:-98.54321}});
 const arrival={op:"set_arrival",groupId,expectedMeetingRevision:revision,expectedArrivalRevision:revision,arrived:true,peerId:groupId,latitude:1};
 expect((await worker.fetch(req(arrival),env)).status).toBe(200);
 expect(JSON.parse(fetch.mock.calls[4][1].body)).toEqual({actor,op:"set_arrival",args:{groupId,expectedMeetingRevision:revision,expectedArrivalRevision:revision,arrived:true}});
});
