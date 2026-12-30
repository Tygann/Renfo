import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const actor="00000000-0000-4000-8000-000000000001",guild="00000000-0000-4000-8000-000000000100";
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,token="fixture-token")=>new Request("https://renfo.app/api/guilds",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("guild command verifies bearer identity, rejects anonymous/invalid, projects acknowledgements",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild,secret:"never"}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req({op:"list"},""),env)).status).toBe(401);
 expect((await worker.fetch(req({op:"list"}),env)).status).toBe(401);
 expect((await worker.fetch(req({op:"create",requestId:guild,name:""}),env)).status).toBe(400);
 const r=await worker.fetch(req({op:"create",requestId:guild,name:" Fellowship ",description:"Across faires",actor:guild,location:"private"}),env);
 expect(r.status).toBe(200);expect(r.headers.get("Cache-Control")).toBe("no-store");
 expect(await r.json()).toEqual({ok:true,guildId:guild});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"create",args:{requestId:guild,name:"Fellowship",description:"Across faires"}});
});
test("Guilds rejects malformed and oversized requests before RPC dispatch",async()=>{
 const fetch=vi.fn().mockImplementation(async()=>json({id:actor}));
 vi.stubGlobal("fetch",fetch);
 const malformed=new Request("https://renfo.app/api/guilds",{method:"POST",headers:{Authorization:"Bearer fixture-token","Content-Type":"application/json"},body:"{"});
 expect((await worker.fetch(malformed,env)).status).toBe(400);
 const over=req({op:"create",requestId:guild,name:"a",description:"x".repeat(4096)});
 expect((await worker.fetch(over,env)).status).toBe(400);
 expect((await worker.fetch(req({op:"preview_link",token:"00000000-0000-0000-0000-000000000000"}),env)).status).toBe(400);
 expect(fetch).toHaveBeenCalledTimes(3);
});

test("identity commands normalize tag, reject malformed tag/crest, never leak availability owner",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor}))
  .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({available:false,owner:guild}))
  .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req({op:"tag_availability",tag:"a-2"}),env)).status).toBe(400);
 expect((await worker.fetch(req({op:"create",tag:"AB2",crest:"unknown",name:"Guild",requestId:guild}),env)).status).toBe(400);
 const availability=await worker.fetch(req({op:"tag_availability",tag:"aB2",actor:guild}),env);
 expect(await availability.json()).toEqual({available:false});
 expect(fetch.mock.calls.at(-1)[0]).toContain("renfo_guild_identity_command");
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"tag_availability",args:{tag:"AB2"}});
 const create=await worker.fetch(req({op:"create",tag:"aB2",crest:"oak",name:"Guild",requestId:guild}),env);
 expect(await create.json()).toEqual({ok:true,guildId:guild});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"create",args:{requestId:guild,name:"Guild",description:"",tag:"AB2",crest:"oak"}});
});

test("own badge exposes only the claimed tag and emblem, never guild membership details",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({badge:{tag:"FIX1",crest:"oak",guildId:guild,owner:actor}}));
 vi.stubGlobal("fetch",fetch);
 expect(await (await worker.fetch(req({op:"own_badge",targetId:guild}),env)).json()).toEqual({badge:{tag:"FIX1",crest:"oak",emblemColor:"forest",emblemShape:"shield"}});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"own_badge",args:{}});
});
