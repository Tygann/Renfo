import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const actor="00000000-0000-4000-8000-000000000001",other="00000000-0000-4000-8000-000000000002",season="00000000-0000-4000-8000-000000000003";
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,token="fixture-token")=>new Request("https://renfo.app/api/attendance",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("attendance route authenticates, projects only date plans and safe private friend identities",async()=>{
 const choice={seasonId:season,openingId:null,label:"2027",startDate:"2027-10-09",endDate:"2027-10-10",location:{lat:1}};
 const friend={seasonId:season,openingId:null,id:other,username:"Friend",email:"private@example.invalid",role:"owner",latitude:1};
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({
  choices:[choice],mine:[{...choice,visibility:"private",userId:actor}],friends:[friend],hidden:"private"
 }));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req({op:"list",festivalId:1},""),env)).status).toBe(401);
 expect(fetch).not.toHaveBeenCalled();
 const response=await worker.fetch(req({op:"set",festivalId:1,seasonId:season,requestId:other,visibility:"private",startDate:"2027-10-09",endDate:"2027-10-10",actor:other,latitude:1}),env);
 expect(response.status).toBe(200);expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({actor,op:"set",args:{festivalId:1,seasonId:season,openingId:null,requestId:other,visibility:"private",startDate:"2027-10-09",endDate:"2027-10-10"}});
 expect(await response.json()).toEqual({choices:[{seasonId:season,openingId:null,label:"2027",startDate:"2027-10-09",endDate:"2027-10-10"}],mine:[{seasonId:season,openingId:null,visibility:"private"}],friends:[{seasonId:season,openingId:null,id:other,username:"Friend",avatar_url:`/api/avatars/${other}`}]});
});
test("attendance denies anonymous and invalid input, cannot default a visibility, and suppresses upstream details",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true})).mockResolvedValueOnce(json({id:actor}))
  .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"refresh_required"}))
  .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({secret:"private upstream"},500));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req({op:"list",festivalId:1}),env)).status).toBe(401);
 expect((await worker.fetch(req({op:"set",festivalId:1,seasonId:season,requestId:other}),env)).status).toBe(400);
 expect((await worker.fetch(req({op:"set",festivalId:1,seasonId:season,requestId:other,visibility:"friends",startDate:"2027-10-10",endDate:"2027-10-09"}),env)).status).toBe(400);
 expect((await worker.fetch(req({op:"list",festivalId:1}),env)).status).toBe(409);
 const response=await worker.fetch(req({op:"list",festivalId:1}),env);
 expect(response.status).toBe(503);expect(await response.text()).not.toContain("private upstream");
});
