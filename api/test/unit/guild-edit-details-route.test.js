import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const actor="00000000-0000-4000-8000-000000000001",guild="00000000-0000-4000-8000-000000000100",rid="00000000-0000-4000-8000-000000000200";
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,token="fixture-token")=>new Request("https://renfo.app/api/guilds",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{ }),"Content-Type":"application/json"},body:typeof body==="string"?body:JSON.stringify(body)});
const base={op:"edit_guild_details",requestId:rid,guildId:guild,name:" New Name ",description:" New Desc ",expectedName:"Old Name",expectedDescription:"Old Desc"};
const identity={tag:"new1",crest:"sun",emblemColor:"ocean",emblemShape:"hexagon",expectedTag:"OLD1",expectedCrest:"oak",expectedEmblemColor:"forest",expectedEmblemShape:"shield"};
afterEach(()=>vi.unstubAllGlobals());
test("one authenticated atomic editor call preserves exact snapshots and canonicalizes only proposed values",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild,privateData:"never"}));vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req({...base,identity},""),env)).status).toBe(401);expect(fetch).not.toHaveBeenCalled();
 const r=await worker.fetch(req({...base,identity}),env);expect(r.status).toBe(200);expect(r.headers.get("Cache-Control")).toBe("no-store");expect(await r.json()).toEqual({ok:true,guildId:guild});
 expect(fetch).toHaveBeenCalledTimes(2);expect(fetch.mock.calls[1][0]).toContain("renfo_guild_edit_details");
 expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({actor,op:"edit_guild_details",args:{requestId:rid,guildId:guild,name:"New Name",description:"New Desc",expectedName:"Old Name",expectedDescription:"Old Desc",identity:{...identity,tag:"NEW1"}}});
});
test("metadata-only and unclaimed identity require explicit valid snapshots, not forced tag claim",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild}));vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req({...base,description:"",expectedDescription:""}),env)).status).toBe(200);
 expect(JSON.parse(fetch.mock.calls[1][1].body).args).not.toHaveProperty("identity");
 const unclaimed={tag:"oak1",crest:"oak",emblemColor:"forest",emblemShape:"circle",expectedTag:null};
 expect((await worker.fetch(req({...base,identity:unclaimed}),env)).status).toBe(200);
 expect(JSON.parse(fetch.mock.calls[3][1].body).args.identity).toEqual({...unclaimed,tag:"OAK1"});
});
test("malformed, mixed, partial or stale-format payloads never reach the privileged RPC",async()=>{
 const fetch=vi.fn().mockImplementation(async()=>json({id:actor}));vi.stubGlobal("fetch",fetch);
 const invalid=[{...base,requestId:undefined},{...base,guildId:"bad"},{...base,name:""},{...base,name:"x".repeat(81)},{...base,description:undefined},{...base,description:"x".repeat(501)},{...base,description:"line\ncontrol"},{...base,expectedName:undefined},{...base,expectedDescription:null},{...base,expectedDescription:"x".repeat(501)},{...base,actor:guild},{...base,tag:"FIX1"},{...base,identity:null},{...base,identity:[]},{...base,identity:{...identity,tag:"1ABC"}},{...base,identity:{...identity,emblemColor:"#ffffff"}},{...base,identity:{...identity,expectedTag:undefined}},{...base,identity:{...identity,expectedTag:"old1"}},{...base,identity:{...identity,expectedTag:""}},{...base,identity:{...identity,expectedCrest:undefined}},{...base,identity:{...identity,expectedEmblemColor:"bad"}},{...base,identity:{...identity,expectedEmblemShape:null}},{...base,identity:{...identity,expectedTag:null}},{...base,identity:{...identity,extra:true}}];
 for(const body of invalid)expect((await worker.fetch(req(body),env)).status).toBe(400);
 expect(fetch).toHaveBeenCalledTimes(invalid.length);expect(fetch.mock.calls.every(x=>String(x[0]).includes("/auth/v1/user"))).toBe(true);
});
test("new body accepts full Unicode metadata snapshots and only new op may exceed legacy exact 2048-byte bound",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,guildId:guild})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({guilds:[],invites:[]})).mockResolvedValueOnce(json({id:actor}));vi.stubGlobal("fetch",fetch);
 const long={...base,description:"祭".repeat(500),expectedDescription:"祭".repeat(500)};
 expect(new TextEncoder().encode(JSON.stringify(long)).length).toBeGreaterThan(2048);
 expect((await worker.fetch(req(long),env)).status).toBe(200);
 const over=JSON.stringify({...base,identity}).padEnd(8193," ");expect((await worker.fetch(req(over),env)).status).toBe(400);
 const old=JSON.stringify({op:"list"});expect((await worker.fetch(req(old.padEnd(2048," ")),env)).status).toBe(200);
 expect((await worker.fetch(req(old.padEnd(2049," ")),env)).status).toBe(400);
 expect(fetch).toHaveBeenCalledTimes(6);
});
test("stale snapshot and domain errors remain private; missing new migration fails closed without fallback",async()=>{
 const fetch=vi.fn();for(const err of ["refresh_required","tag_unavailable","tag_rename_wait","content_rejected","unavailable","try_later"]){fetch.mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:err,privateData:"never"}));}
 fetch.mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({message:"missing RPC"},404));vi.stubGlobal("fetch",fetch);
 const expected=[[409,"Refresh Guilds before trying again."],[409,"That tag is unavailable. Choose another."],[409,"A tag can be changed once every 24 hours. Emblem changes are still available."],[400,"That text does not meet Guild community standards. Revise it and try again."],[404,"That guild or invitation is unavailable."],[429,"Please wait before trying again."]];
 for(const [status,message] of expected){const r=await worker.fetch(req({...base,identity}),env);expect(r.status).toBe(status);expect(await r.json()).toEqual({message});}
 expect((await worker.fetch(req({...base,identity}),env)).status).toBe(503);expect(fetch).toHaveBeenCalledTimes(14);expect(fetch.mock.calls.filter((_,i)=>i%2===1).every(x=>String(x[0]).includes("renfo_guild_edit_details"))).toBe(true);
});
