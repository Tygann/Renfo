import { afterEach, expect, test, vi } from "vitest";
import worker from "../../worker.js";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const [actor,guild,target,rid]=[1,2,3,4].map(uid);
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const request=(body,token="fixture-token")=>new Request("https://renfo.app/api/guild-report",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("report API verifies identity, bounds operations, and projects private moderation responses",async()=>{
  const fetch=vi.fn()
   .mockResolvedValueOnce(json({id:actor,is_anonymous:true}))
   .mockResolvedValueOnce(json({id:actor}))
   .mockResolvedValueOnce(json({id:actor}))
   .mockResolvedValueOnce(json({ok:true,id:rid,reporterEmail:"must-not-leak"}))
   .mockResolvedValueOnce(json({id:actor}))
   .mockResolvedValueOnce(json({error:"not_authorized"}))
   .mockResolvedValueOnce(json({id:actor}))
   .mockResolvedValueOnce(json({items:[{id:rid,kind:"member",reason:"harassment",createdAt:"2026-12-29T12:00:00Z",guildName:"Fixture",content:"Member",reporterId:target}]}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(request({op:"list"},""),env)).status).toBe(401);
  expect((await worker.fetch(request({op:"list"}),env)).status).toBe(401);
  expect((await worker.fetch(request({guildId:guild,targetId:target,requestId:rid,reason:"invalid",kind:"member"}),env)).status).toBe(400);
  const r=await worker.fetch(request({guildId:guild,targetId:target,requestId:rid,reason:"harassment",kind:"member",actor:target,email:"private",location:"never"}),env);
  expect(r.status).toBe(200);expect(r.headers.get("Cache-Control")).toBe("no-store");
  expect(await r.json()).toEqual({ok:true,id:rid});
  expect(JSON.parse(fetch.mock.calls[3][1].body)).toEqual({actor,op:"report",args:{guildId:guild,targetId:target,requestId:rid,kind:"member",reason:"harassment"}});
  expect((await worker.fetch(request({op:"list"}),env)).status).toBe(403);
  const queue=await worker.fetch(request({op:"list"}),env);
  expect(queue.status).toBe(200);
  expect(await queue.json()).toEqual({items:[{id:rid,kind:"member",reason:"harassment",createdAt:"2026-12-29T12:00:00Z",guildName:"Fixture",content:"Member"}]});
});

test("accepted-friend badge reports accept only displayed tag and target, with scoped moderator queue",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor}))
  .mockResolvedValueOnce(json({ok:true,id:rid,guildId:guild,owner:target}))
  .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({items:[{id:rid,kind:"guild",reason:"objectionable",createdAt:"2026-12-29T12:00:00Z",guildName:"Fixture",content:"Guild tag: OAK",badgeOnly:true}]}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(request({op:"report_badge",guildId:guild,targetId:target,requestId:rid,observedTag:"OAK",reason:"objectionable"}),env)).status).toBe(400);
 const response=await worker.fetch(request({op:"report_badge",targetId:target,requestId:rid,observedTag:"oak",reason:"objectionable",actor:guild}),env);
 expect(await response.json()).toEqual({ok:true,id:rid});
 expect(fetch.mock.calls[2][0]).toContain("renfo_guild_badge_report");
 expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({actor,op:"report_badge",args:{targetId:target,requestId:rid,observedTag:"OAK",reason:"objectionable"}});
 expect((await (await worker.fetch(request({op:"list"}),env)).json()).items[0]).toMatchObject({kind:"guild",badgeOnly:true,content:"Guild tag: OAK"});
});
