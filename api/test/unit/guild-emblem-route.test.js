import { afterEach, expect, test, vi } from "vitest";
import worker from "../../worker.js";
import { guildCrests, guildEmblemColors, guildEmblemShapes, projectGuildEmblem, projectGuildBadge } from "../../domain/guild-identity.js";
const actor="00000000-0000-4000-8000-000000000001",guild="00000000-0000-4000-8000-000000000100",rid="00000000-0000-4000-8000-000000000200";
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const request=(body,token="fixture-token")=>new Request("https://renfo.app/api/guilds",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{ }),"Content-Type":"application/json"},body:JSON.stringify(body)});
const pair={emblemColor:"ocean",emblemShape:"hexagon"};
const create={op:"create_with_emblem",requestId:rid,name:"Fixture Guild",tag:"oak1",crest:"oak",...pair};
const update={op:"set_identity_with_emblem",requestId:rid,guildId:guild,expectedTag:"OAK1",tag:"oak1",crest:"sun",...pair};
afterEach(()=>vi.unstubAllGlobals());
test("all 144 independent combinations project exactly; legacy mappings remain deterministic and partial/invalid responses fail closed",()=>{
 expect([...guildCrests]).toEqual(["oak","crown","stag","rose","moon","sun"]);
 expect([...guildEmblemColors]).toEqual(["forest","gold","russet","crimson","indigo","amber","ocean","slate"]);
 expect([...guildEmblemShapes]).toEqual(["shield","circle","hexagon"]);
 const legacy={oak:"forest",crown:"gold",stag:"russet",rose:"crimson",moon:"indigo",sun:"amber"};
 for(const [crest,emblemColor] of Object.entries(legacy))expect(projectGuildEmblem({crest})).toEqual({crest,emblemColor,emblemShape:"shield"});
 for(const crest of guildCrests)for(const emblemColor of guildEmblemColors)for(const emblemShape of guildEmblemShapes){
  const emblem={crest,emblemColor,emblemShape};
  expect(projectGuildBadge({tag:"FIX1",...emblem,guildId:guild,privateNote:"never"})).toEqual({tag:"FIX1",...emblem});
 }
 for(const invalid of [{crest:"oak",emblemColor:"forest"},{crest:"oak",emblemShape:"shield"},{crest:"oak",emblemColor:null,emblemShape:null},{crest:"oak",emblemColor:"#fff",emblemShape:"shield"},{crest:"oak",emblemColor:"forest",emblemShape:"triangle"},{crest:"unknown",...pair},{crest:"oak",emblemColor:["forest"],emblemShape:"shield"}])expect(projectGuildBadge({tag:"FIX1",...invalid})).toBeNull();
});
test("new aliases are authenticated, canonicalized, use the migration-required RPC, and strip unrelated fields",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild,privateNote:"never"})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(request(create,""),env)).status).toBe(401);
 const a=await worker.fetch(request({...create,actor:guild,description:" Context ",location:"private"}),env);
 expect(a.status).toBe(200);expect(a.headers.get("Cache-Control")).toBe("no-store");expect(await a.json()).toEqual({ok:true,guildId:guild});
 expect(fetch.mock.calls.at(-1)[0]).toContain("renfo_guild_emblem_command");
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"create",args:{requestId:rid,name:"Fixture Guild",description:"Context",tag:"OAK1",crest:"oak",...pair}});
 expect((await worker.fetch(request(update),env)).status).toBe(200);
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"set_identity",args:{requestId:rid,guildId:guild,expectedTag:"OAK1",tag:"OAK1",crest:"sun",...pair}});
});
test("invalid, incomplete, mixed or noncanonical visual values never reach RPC",async()=>{
 const fetch=vi.fn().mockImplementation(async()=>json({id:actor}));vi.stubGlobal("fetch",fetch);
 const invalid=[{...create,emblemColor:undefined},{...create,emblemShape:undefined},{...create,tag:undefined},{...create,crest:undefined},{...create,emblemColor:"#ffffff"},{...create,emblemColor:"Forest"},{...create,emblemShape:"triangle"},{...create,emblemShape:null},{...create,emblemColor:["forest"]},{...create,op:"create"},{...update,op:"set_identity"},{op:"list",...pair},{op:"set_primary",requestId:rid,guildId:guild,...pair},{...update,expectedTag:undefined},{...update,expectedTag:""},{...update,tag:"1ABC"}];
 for(const body of invalid)expect((await worker.fetch(request(body),env)).status).toBe(400);
 expect(fetch).toHaveBeenCalledTimes(invalid.length);expect(fetch.mock.calls.every(c=>String(c[0]).includes("/auth/v1/user"))).toBe(true);
});
test("migration absent fails closed for new writes; legacy requests still use legacy RPC",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({message:"RPC unavailable"},404)).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild}));vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(request(create),env)).status).toBe(503);
 const {emblemColor,emblemShape,...old}=create;void emblemColor;void emblemShape;
 expect((await worker.fetch(request({...old,op:"create"}),env)).status).toBe(200);
 expect(fetch.mock.calls.at(-1)[0]).toContain("renfo_guild_identity_command");
});
test("member list/detail and own badge project the effective pair, no extra identity or invitation disclosure",async()=>{
 const row={id:guild,name:"Fixture Guild",description:"",role:"member",tag:"FIX1",crest:"sun",...pair,private:"never"}, invite={id:guild,name:"Fixture Guild",description:"",expiresAt:"2027-01-01T00:00:00Z",tag:"FIX1",crest:"sun",...pair};
 const calls=[{guilds:[row],invites:[invite],primaryGuildId:guild,badgeVisible:false},{guild:row,members:[],pendingInvites:[],primaryGuildId:guild,badgeVisible:false},{badge:{tag:"FIX1",crest:"sun",...pair,guildId:guild}},{guilds:[{...row,emblemShape:"triangle"}],invites:[]}];
 const fetch=vi.fn();for(const result of calls)fetch.mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json(result));vi.stubGlobal("fetch",fetch);
 const list=await (await worker.fetch(request({op:"list"}),env)).json();
 expect(list.guilds[0]).toEqual({id:guild,name:"Fixture Guild",description:"",role:"member",tag:"FIX1",crest:"sun",...pair});
 expect(list.invites[0]).toEqual({id:guild,name:"Fixture Guild",description:"",expiresAt:"2027-01-01T00:00:00Z"});
 expect((await (await worker.fetch(request({op:"detail",guildId:guild}),env)).json()).guild).toEqual(list.guilds[0]);
 expect(await (await worker.fetch(request({op:"own_badge"}),env)).json()).toEqual({badge:{tag:"FIX1",crest:"sun",...pair}});
 expect((await worker.fetch(request({op:"list"}),env)).status).toBe(503);
});
