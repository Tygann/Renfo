import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const actor=id(1),installationId=id(2),proof="a".repeat(64),deviceToken="b".repeat(64);
const base={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const enabled={...base,RENFO_APNS_ENABLED:"true",RENFO_APNS_TRANSPORT_VERIFIED:"true",RENFO_APNS_TEAM_ID:"TEAMID1234",RENFO_APNS_TOPIC:"com.tyler.Renfo",RENFO_APNS_PRODUCTION_KEY_ID:"KEYID12345",RENFO_APNS_PRODUCTION_PRIVATE_KEY:"-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----",FESTIVAL_SNAPSHOT_KV:{get:vi.fn(),put:vi.fn()}};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
const request=(body,token="fixture")=>new Request("https://renfo.app/api/notification-device",{method:"POST",headers:token?{Authorization:"Bearer "+token}:{},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("registration is unavailable until provider and transport gates are verified; authenticated actor alone owns request",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor}))
 .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,leaseUntil:"2027-01-16T02:00:00Z",deviceToken:"never return"}));
 vi.stubGlobal("fetch",fetch);
 const cmd={op:"register",environment:"production",installationId,proof,generation:1,deviceToken,directMessages:true,guildMessages:false,announcements:false,actor:id(99)};
 expect((await worker.fetch(request(cmd,""),enabled)).status).toBe(401);
 const unavailable=await worker.fetch(request({op:"available",environment:"production"}),base);
 expect(await unavailable.json()).toEqual({available:false});
 expect((await worker.fetch(request(cmd),{...enabled,RENFO_APNS_TRANSPORT_VERIFIED:"false"})).status).toBe(503);
 expect((await worker.fetch(request({...cmd,proof:"0".repeat(64)}),enabled)).status).toBe(400);
 const response=await worker.fetch(request(cmd),enabled);
 expect(response.status).toBe(200);expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(await response.json()).toEqual({ok:true,leaseUntil:"2027-01-16T02:00:00Z"});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"register",args:{installationId,proof,generation:1,environment:"production",deviceToken,directMessages:true,guildMessages:false,announcements:false}});
});
test("revocation capability works without expired session or enabled delivery, never returns private fields",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({ok:true,token:"private",owner:actor}));
 vi.stubGlobal("fetch",fetch);
 const response=await worker.fetch(request({op:"revoke",installationId,proof,generation:2,actor,deviceToken},""),base);
 expect(response.status).toBe(200);expect(await response.json()).toEqual({ok:true});
 expect(fetch).toHaveBeenCalledTimes(1);
 expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({actor:null,op:"revoke",args:{installationId,proof,generation:2}});
});

test("initial reservation is authenticated and returns no device identity fields",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,owner:"private",deviceToken:"private"}));
 vi.stubGlobal("fetch",fetch);
 const body={op:"reserve",environment:"production",installationId,proof,generation:1,deviceToken,actor:id(99)};
 expect((await worker.fetch(request(body,""),enabled)).status).toBe(401);
 const result=await worker.fetch(request(body),enabled);
 expect(result.status).toBe(200);expect(await result.json()).toEqual({ok:true});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"reserve",args:{installationId,proof,generation:1}});
});
