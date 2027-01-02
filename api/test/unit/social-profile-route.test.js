import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`,actor=uid(1),target=uid(2);
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(body,token="fixture")=>new Request("https://renfo.app/api/social-profile",{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("profile route requires actual owner, validates consent and strips private fields from peer responses",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({profile:{revision:1,persona:"Baron",interests:"",homeFaire:null,favoriteFaires:[{id:1,name:"Faire",latitude:10}],visits:[{id:1,name:"Faire",year:2024,checkedInAt:"secret",distance:3}],shareProfile:true,shareVisitHistory:true,email:"secret"}}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req({op:"read"},""),env)).status).toBe(401);
 const save={op:"save",revision:0,requestId:uid(3),persona:"Baron",interests:"",homeFaireId:null,favoriteFaireIds:[],shareProfile:false,shareVisitHistory:true};
 expect((await worker.fetch(req(save),env)).status).toBe(400);
 expect(fetch).toHaveBeenCalledTimes(1);
 const response=await worker.fetch(req({op:"friend",targetId:target,actor:target}),env);
 expect(response.status).toBe(200);expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"friend",args:{targetId:target}});
 expect(await response.json()).toEqual({profile:{revision:1,persona:"Baron",interests:"",homeFaire:null,favoriteFaires:[{id:1,name:"Faire"}],visits:[{id:1,name:"Faire",year:2024}]}});
});
