import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const actor="00000000-0000-4000-8000-000000000001",target="00000000-0000-4000-8000-000000000002",guild="00000000-0000-4000-8000-000000000100",rid="00000000-0000-4000-8000-000000000200";
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const response=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,token="fixture-token")=>new Request("https://renfo.app/api/guilds",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
const base={op:"set_member_title",guildId:guild,requestId:rid,targetId:target,title:" King’s Hand ",expectedTitle:null};
afterEach(()=>vi.unstubAllGlobals());
test("title set/clear allows authenticated self-target, normalizes Unicode spaces, preserves expected snapshot and exact receipt",async()=>{
 const fetch=vi.fn();
 for(let i=0;i<4;i++)fetch.mockResolvedValueOnce(response({id:actor})).mockResolvedValueOnce(response({ok:true,guildId:guild,title:"never returned"}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req(base,""),env)).status).toBe(401);
 const r=await worker.fetch(req(base),env);expect(r.status).toBe(200);expect(r.headers.get("Cache-Control")).toBe("no-store");expect(await r.json()).toEqual({ok:true,guildId:guild});
 expect(fetch.mock.calls[1][0]).toContain("renfo_guild_member_titles");
 expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({actor,op:"set_member_title",args:{guildId:guild,requestId:rid,targetId:target,title:"King’s Hand",expectedTitle:null}});
 expect((await worker.fetch(req({...base,targetId:actor,title:"Owner"}),env)).status).toBe(200);
 expect(JSON.parse(fetch.mock.calls[3][1].body).args.targetId).toBe(actor);
 expect((await worker.fetch(req({...base,title:"\u00a0\u2003",expectedTitle:"King’s Hand"}),env)).status).toBe(200);
 expect(JSON.parse(fetch.mock.calls[5][1].body).args.title).toBeNull();
 expect((await worker.fetch(req({...base,title:"👑".repeat(24),expectedTitle:"King’s Hand"}),env)).status).toBe(200);
});
test("malformed or overlong titles, invisible controls and role-shaped extra keys fail before RPC",async()=>{
 const fetch=vi.fn().mockImplementation(async()=>response({id:actor}));vi.stubGlobal("fetch",fetch);
 const invalid=[{...base,title:undefined},{...base,expectedTitle:undefined},{...base,targetId:"bad"},{...base,requestId:"bad"},{...base,title:[]},{...base,title:42},{...base,expectedTitle:" "},{...base,expectedTitle:" King "},{...base,title:"x".repeat(25)},{...base,title:"👑".repeat(25)},{...base,title:"a\u200b"},{...base,title:"a\u202e"},{...base,title:"\n"},{...base,title:"a\u0085"},{...base,title:"a\u2028"},{...base,role:"owner"},{...base,actor:guild},{...base,color:"red"}];
 for(const body of invalid)expect((await worker.fetch(req(body),env)).status).toBe(400);
 expect(fetch).toHaveBeenCalledTimes(invalid.length);expect(fetch.mock.calls.every(c=>String(c[0]).includes("/auth/v1/user"))).toBe(true);
});
test("anonymous, stale snapshot, revocation, blocked target and absent migration fail closed",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(response({id:actor,is_anonymous:true}));
 for(const error of ["unavailable","refresh_required","try_later","content_rejected"])fetch.mockResolvedValueOnce(response({id:actor})).mockResolvedValueOnce(response({error,private:"never"}));
 fetch.mockResolvedValueOnce(response({id:actor})).mockResolvedValueOnce(response({message:"missing RPC"},404));vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req(base),env)).status).toBe(401);
 for(const status of [404,409,429,400]){const r=await worker.fetch(req(base),env);expect(r.status).toBe(status);expect(await r.json()).not.toHaveProperty("private");}
 expect((await worker.fetch(req(base),env)).status).toBe(503);
 expect(fetch.mock.calls.slice(1).filter((_,i)=>i%2===1).every(c=>String(c[0]).includes("renfo_guild_member_titles"))).toBe(true);
});
test("authorized detail projects optional titles only on real member rows, not role, invites, guild or other private fields",async()=>{
 const detail={guild:{id:guild,name:"Fixture Guild",description:"",role:"owner",title:"secret"},members:[{id:actor,username:"Owner fixture",role:"owner",title:"King’s Hand",private:"never"},{id:target,username:"Member fixture",role:"member",title:"Owner"}],pendingInvites:[{id:target,username:"Pending fixture",expiresAt:"2027-01-01T00:00:00Z",title:"secret"}],primaryGuildId:null};
 const fetch=vi.fn().mockResolvedValueOnce(response({id:actor})).mockResolvedValueOnce(response(detail))
  .mockResolvedValueOnce(response({id:actor})).mockResolvedValueOnce(response({...detail,members:[{id:actor,username:"Owner fixture",role:"owner",title:null},{id:target,username:"Member fixture",role:"member"}]}))
  .mockResolvedValueOnce(response({id:actor})).mockResolvedValueOnce(response({...detail,members:[{id:target,username:"Member fixture",role:"member",title:"bad\u202e"}]}));
 vi.stubGlobal("fetch",fetch);
 const r=await worker.fetch(req({op:"detail",guildId:guild,after:target}),env);expect(r.status).toBe(200);const result=await r.json();
 expect(result.members).toEqual([{id:actor,username:"Owner fixture",role:"owner",avatar_url:`/api/avatars/${actor}`,title:"King’s Hand"},{id:target,username:"Member fixture",role:"member",avatar_url:`/api/avatars/${target}`,title:"Owner"}]);
 expect(result.guild).not.toHaveProperty("title");expect(result.pendingInvites[0]).not.toHaveProperty("title");
 expect(fetch.mock.calls[1][0]).toContain("renfo_guild_member_titles");expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({actor,op:"detail",args:{guildId:guild,after:target}});
 const absent=await (await worker.fetch(req({op:"detail",guildId:guild}),env)).json();expect(absent.members.every(m=>!("title" in m))).toBe(true);
 expect((await worker.fetch(req({op:"detail",guildId:guild}),env)).status).toBe(503);
});
