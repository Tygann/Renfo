import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`,actor=uid(1),g=uid(2);
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const membershipEpoch="2027-01-01T08:00:00+00:00";
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,token="fixture")=>new Request("https://renfo.app/api/guild-announcements",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("guild announcements accepts only authenticated owner-scoped commands and private preference",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({enabled:true,revision:1,membershipEpoch,otherMembers:["secret"]}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req({op:"read",guildId:g},""),env)).status).toBe(401);
 expect((await worker.fetch(req({op:"enable",guildId:g,requestId:uid(3)}),env)).status).toBe(400);
 const response=await worker.fetch(req({op:"enable",guildId:g,requestId:uid(3),revision:0,membershipEpoch,actor:g}),env);
 expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(await response.json()).toEqual({enabled:true,revision:1,membershipEpoch});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"enable",args:{guildId:g,requestId:uid(3),revision:0,membershipEpoch}});
});
