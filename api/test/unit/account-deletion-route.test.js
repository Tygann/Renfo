import { afterEach, expect, test, vi } from "vitest";
import worker from "../../worker.js";
import { runAccountMediaCleanup } from "../../domain/account-deletion.js";

const actor = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const submission = "33333333-3333-4333-8333-333333333333";
const lease = "44444444-4444-4444-8444-444444444444";
const jid = "55555555-5555-4555-8555-555555555555";
const prefix = "submission-assets/create/" + submission + "/";
const env = () => ({
  SUPABASE_URL: "https://example.invalid",
  SUPABASE_API_KEY: "fixture-public",
  SUPABASE_SERVICE_ROLE_KEY: "fixture-service",
  ALLOWED_ORIGINS: "https://web.renfo.app",
  FESTIVAL_ASSETS_PUBLIC: { delete: vi.fn(), get: vi.fn() },
  SUBMISSION_ASSETS_PRIVATE: { delete: vi.fn(), list: vi.fn(async () => ({ objects: [{key: prefix + "map.abcdef.png"}], truncated: false })) },
});
const request = (body = {confirm:true}, {token="fixture-token",method="POST",origin="https://web.renfo.app",type="application/json"} = {}) => new Request("https://web.renfo.app/api/account/delete", {
  method, headers: { "Content-Type": type, ...(token ? {Authorization: "Bearer " + token} : {}), Origin:origin },
  ...(method==="POST" ? {body:JSON.stringify(body)} : {}),
});
const job = (kind="avatar",objectId=actor,owner=actor) => ({id:jid,actor:owner,kind,objectId,lease});
function transport({user={id:actor},deletion={ok:true,appleRevocationRequired:true},deleteStatus=200,jobs=[job()],finish=true,pending=true}={}) {
  const calls=[];
  const fetcher=vi.fn(async (url,init={})=>{
    const path=new URL(url).pathname, payload=init.body?JSON.parse(init.body):null;
    calls.push({path,payload,auth:init.headers?.get("Authorization"),key:init.headers?.get("apikey")});
    if(path==="/auth/v1/user")return user?Response.json(user):new Response(null,{status:401});
    if(path.endsWith("/renfo_account_delete"))return Response.json(deletion,{status:deleteStatus});
    if(path.endsWith("/renfo_account_cleanup_claim"))return Response.json(jobs);
    if(path.endsWith("/renfo_account_cleanup_finish"))return Response.json(finish);
    if(path.endsWith("/renfo_account_cleanup_pending"))return Response.json(pending);
    throw new Error("unexpected synthetic request");
  });
  vi.stubGlobal("fetch",fetcher);
  return calls;
}
afterEach(()=>vi.unstubAllGlobals());

test("actual Worker delete endpoint requires bearer and explicit confirmation, rejects arbitrary targets and invalid method/origin",async()=>{
  const e=env(),calls=transport();
  for (const [req,status] of [
    [request(undefined,{token:""}),401],
    [request({confirm:false}),400],
    [request({confirm:true,targetId:other}),400],
    [request({confirm:true,extra:"x".repeat(200)}),400],
    [request(undefined,{type:"text/plain"}),400],
    [request(undefined,{method:"GET"}),405],
    [request(undefined,{method:"OPTIONS"}),204],
    [request(undefined,{origin:"https://evil.invalid"}),403],
  ]) {
    const res=await worker.fetch(req,e,{});
    expect(res.status).toBe(status);
    expect(res.headers.get("Cache-Control")).toContain("no-store");
  }
  expect(calls.every(c=>c.path==="/auth/v1/user")).toBe(true);
  expect(e.FESTIVAL_ASSETS_PUBLIC.delete).not.toHaveBeenCalled();
});

test("confirmed deletion invokes only new user-scoped RPC and durable worker cleanup, no legacy/service delete",async()=>{
  const e=env(),calls=transport({jobs:[job(),{...job("create",submission),id:other}]});
  const res=await worker.fetch(request(),e,{});
  expect(res.status).toBe(200);
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(await res.json()).toEqual({ok:true,cleanupPending:true,appleRevocationRequired:true});
  expect(calls[1]).toEqual({path:"/rest/v1/rpc/renfo_account_delete",payload:{},auth:"Bearer fixture-token",key:"fixture-public"});
  expect(calls[2].payload).toEqual({p_actor:actor,p_limit:8});
  expect(calls[2].key).toBe("fixture-service");
  expect(e.FESTIVAL_ASSETS_PUBLIC.delete).toHaveBeenCalledExactlyOnceWith("profile-avatars/"+actor+".webp");
  expect(e.SUBMISSION_ASSETS_PRIVATE.list).toHaveBeenCalledExactlyOnceWith({prefix,limit:100});
  expect(e.SUBMISSION_ASSETS_PRIVATE.delete).toHaveBeenCalledExactlyOnceWith([prefix+"map.abcdef.png"]);
  expect(calls.filter(c=>c.path.endsWith("/renfo_account_cleanup_finish")).every(c=>c.payload.p_complete===true)).toBe(true);
});

test("revoked session is denied, unavailable or malformed RPC result never claims deletion and never falls back",async()=>{
  const e=env();
  for(const [options,status] of [[{user:null},401],[{user:{id:actor,is_anonymous:true}},401],[{deleteStatus:403},401],[{deleteStatus:404},503],[{deleteStatus:503},503],[{deletion:{ok:true}},503]]) {
    const calls=transport(options);
    const res=await worker.fetch(request(),e,{});
    expect(res.status).toBe(status);
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
    expect((await res.json()).ok).toBeUndefined();
    expect(calls.some(c=>c.path.endsWith("/delete_user")||c.path.includes("cleanup"))).toBe(false);
  }
});

test("post-commit R2 or acknowledgement failure does not report account deletion failed",async()=>{
  const e=env();e.FESTIVAL_ASSETS_PUBLIC.delete.mockRejectedValue(Error("private-key"));const calls=transport();
  const res=await worker.fetch(request(),e,{});
  expect(res.status).toBe(200);
  const body=await res.json();
  expect(body).toEqual({ok:true,cleanupPending:true,appleRevocationRequired:true});
  expect(JSON.stringify(body)).not.toContain("private-key");
  expect(calls.find(c=>c.path.endsWith("/renfo_account_cleanup_finish")).payload.p_complete).toBe(false);
});

test("paged sweep leaves incomplete task for retry; no untrusted/scoped-out job or prefix can delete",async()=>{
  const e=env();
  e.SUBMISSION_ASSETS_PRIVATE.list.mockResolvedValue({objects:[{key:prefix+"one.png"}],truncated:true});
  let calls=transport({jobs:[job("create",submission)]});
  await runAccountMediaCleanup(e);
  expect(calls.find(c=>c.path.endsWith("/renfo_account_cleanup_finish")).payload.p_complete).toBe(false);
  e.SUBMISSION_ASSETS_PRIVATE.delete.mockClear();
  transport({jobs:[job("create",submission,other)]});
  await expect(runAccountMediaCleanup(e,actor)).rejects.toThrow("Invalid account cleanup jobs");
  expect(e.SUBMISSION_ASSETS_PRIVATE.delete).not.toHaveBeenCalled();
  e.SUBMISSION_ASSETS_PRIVATE.list.mockResolvedValue({objects:[{key:"published-festivals/logo.png"}],truncated:false});
  calls=transport({jobs:[job("create",submission)]});
  await expect(runAccountMediaCleanup(e,actor)).rejects.toThrow("Account media cleanup incomplete");
  expect(e.SUBMISSION_ASSETS_PRIVATE.delete).not.toHaveBeenCalled();
  expect(calls.find(c=>c.path.endsWith("/renfo_account_cleanup_finish")).payload.p_complete).toBe(false);
});

test("deleted account avatar never returned during queued media cleanup or profile verification outage",async()=>{
  const e=env();e.FESTIVAL_ASSETS_PUBLIC.get.mockResolvedValue({body:"private-avatar"});
  for(const [rows,status,expected] of [[[],200,404],[[],503,503],[[{id:actor}],200,200]]) {
    vi.stubGlobal("fetch",vi.fn(async url=>{
      const u=new URL(url);expect(u.pathname).toBe("/rest/v1/profiles");expect(u.searchParams.get("id")).toBe("eq."+actor);
      return Response.json(rows,{status});
    }));
    const res=await worker.fetch(new Request("https://web.renfo.app/api/avatars/"+actor),e,{});
    expect(res.status).toBe(expected);expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.text()).toBe(expected===200?"private-avatar":"");
  }
});
