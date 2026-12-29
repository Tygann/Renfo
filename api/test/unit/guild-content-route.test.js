import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`,actor=id(1),g=id(2),post=id(3),reqId=id(4);
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(path,body,token="fixture")=>new Request("https://renfo.app/api/guild-"+path,{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("guild content uses authenticated actor, bounded request and no-store acknowledgement",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,id:post,secret:"ignore"})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"unavailable"}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req("feed",{op:"list",guildId:g},""),env)).status).toBe(401);
 expect((await worker.fetch(req("feed",{op:"list",guildId:g}),env)).status).toBe(401);
 expect((await worker.fetch(req("feed",{op:"create",guildId:g,itemId:post,requestId:reqId,body:"x".repeat(4001)}),env)).status).toBe(400);
 const response=await worker.fetch(req("feed",{op:"create",guildId:g,itemId:post,requestId:reqId,body:"hi",actor:g}),env);
 expect(response.status).toBe(200);expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(await response.json()).toEqual({ok:true,id:post});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"create",args:{guildId:g,itemId:post,requestId:reqId,body:"hi"}});
 expect((await worker.fetch(req("feed",{op:"comments",guildId:g,postId:post}),env)).status).toBe(404);
});
test("guild content rejection is an actionable private error",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"content_rejected",private:"ignore"}));
 vi.stubGlobal("fetch",fetch);
 const response=await worker.fetch(req("feed",{op:"create",guildId:g,itemId:post,requestId:reqId,body:"Fixture content"}),env);
 expect(response.status).toBe(400);expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(await response.json()).toEqual({message:"That text does not meet Guild community standards. Revise it and try again."});
});
