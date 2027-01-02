import { afterEach, expect, test, vi } from "vitest";
import worker from "../../worker.js";
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const actor = id(1), targetId = id(2), messageId = id(3);
const env = { SUPABASE_URL:"https://example.invalid", SUPABASE_API_KEY:"fixture-public", SUPABASE_SERVICE_ROLE_KEY:"fixture-server" };
const json = (body,status=200) => new Response(JSON.stringify(body), {status});
function request(body, token="fixture") {
  return new Request("https://renfo.app/api/messages", { method:"POST", headers:token?{Authorization:`Bearer ${token}`}:{}, body:JSON.stringify(body) });
}
afterEach(() => vi.unstubAllGlobals());
test("Worker binds the authenticated actor, whitelists fields and uses no-store", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor}))
    .mockResolvedValueOnce(json({ok:true,id:messageId,private:"do not leak"}));
  vi.stubGlobal("fetch",fetch);
  const cmd = {op:"send",kind:"friend",targetId,messageId,body:" hello ",actor:targetId};
  expect((await worker.fetch(request(cmd,""),env)).status).toBe(401);
  expect((await worker.fetch(request(cmd),env)).status).toBe(401);
  expect((await worker.fetch(request({...cmd,body:"x".repeat(2001)}),env)).status).toBe(400);
  const response = await worker.fetch(request(cmd),env);
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({ok:true,id:messageId});
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"send",args:{kind:"friend",targetId,messageId,body:"hello"}});
});
test("Private list excludes unapproved upstream fields and rejects spoofed authors",async()=>{
  const row={id:messageId,authorId:targetId,username:"Fixture",body:"hello",sentAt:"2027-01-02T02:00:00Z",mine:false};
  const result={items:[{...row,email:"secret"}],hasMore:false,muted:false,unread:true};
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json(result))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({...result,items:[{...row,mine:true}]}))
    .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"unavailable",email:"secret"}));
  vi.stubGlobal("fetch",fetch);
  const command={op:"list",kind:"friend",targetId};
  const response=await worker.fetch(request(command),env);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({items:[row],hasMore:false,muted:false,unread:true});
  expect((await worker.fetch(request(command),env)).status).toBe(503);
  const denial=await worker.fetch(request(command),env);
  expect(denial.status).toBe(404);
  expect(await denial.text()).not.toContain("secret");
});
test("Paging needs both values; private moderator queue stays scoped",async()=>{
  const sentAt="2027-01-02T02:00:00Z";
  const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor}))
    .mockResolvedValueOnce(json({error:"not_authorized"})).mockResolvedValueOnce(json({id:actor}))
    .mockResolvedValueOnce(json({items:[],hasMore:false}));
  vi.stubGlobal("fetch",fetch);
  expect((await worker.fetch(request({op:"inbox",beforeId:messageId}),env)).status).toBe(400);
  expect((await worker.fetch(request({op:"reports",actor:targetId}),env)).status).toBe(403);
  const response=await worker.fetch(request({op:"inbox",beforeAt:sentAt,beforeId:messageId}),env);
  expect(response.status).toBe(200);
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"inbox",args:{beforeId:messageId,beforeAt:sentAt}});
});
