import {afterEach,expect,test,vi} from "vitest";
import {runNotificationDelivery} from "../../domain/apns-notifications.js";
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const token="c".repeat(64),collapse="d".repeat(64),now=Date.UTC(2027,0,2,2);
const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
afterEach(()=>vi.unstubAllGlobals());
async function fixture(){
 const pair=await crypto.subtle.generateKey({name:"ECDSA",namedCurve:"P-256"},true,["sign","verify"]);
 const bytes=new Uint8Array(await crypto.subtle.exportKey("pkcs8",pair.privateKey));
 const pem="-----BEGIN PRIVATE KEY-----\n"+btoa(String.fromCharCode(...bytes))+"\n-----END PRIVATE KEY-----";
 const data=new Map(),kv={get:vi.fn(async k=>data.get(k)??null),put:vi.fn(async(k,v)=>data.set(k,v))};
 return {data,pair,env:{SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server",RENFO_APNS_ENABLED:"true",RENFO_APNS_TRANSPORT_VERIFIED:"true",RENFO_APNS_TEAM_ID:"TEAMID1234",RENFO_APNS_TOPIC:"com.tyler.Renfo",RENFO_APNS_PRODUCTION_KEY_ID:"KEYID12345",RENFO_APNS_PRODUCTION_PRIVATE_KEY:pem,FESTIVAL_SNAPSHOT_KV:kv}};
}
test("disabled or unverified delivery never claims or calls a provider",async()=>{
 const fetch=vi.fn();vi.stubGlobal("fetch",fetch);
 expect(await runNotificationDelivery({},now)).toEqual({enabled:false,attempted:0});
 const {env}=await fixture();
 expect(await runNotificationDelivery({...env,RENFO_APNS_TRANSPORT_VERIFIED:"false"},now)).toEqual({enabled:false,attempted:0});
 expect(fetch).not.toHaveBeenCalled();
});
test("actual provider adapter sends only generic activity, validates preflight, reuses encrypted JWT and classifies retry outcomes",async()=>{
 const {env,data,pair}=await fixture();
 const claims=[1,2,3,4,5,6].map(n=>({id:id(n),claimId:id(n+100)}));
 const settlements=[],auth=[];
 const fetch=vi.fn(async(url,options)=>{
  url=String(url);
  if(url.startsWith("https://example.invalid")){
   const body=JSON.parse(options.body);
   if(body.op==="claim")return json({items:claims});
   if(body.op==="preflight"){
    if(body.args.id===id(1))return json({eligible:false});
    return json({eligible:true,environment:"production",deviceToken:token,collapseId:collapse,private:"ignored"});
   }
   if(body.op==="settle"){settlements.push(body.args);return json({ok:true});}
  }
  // Fixture fetch only. Never call any Apple service.
  expect(url).toBe("https://api.push.apple.com/3/device/"+token);
  expect(options.redirect).toBe("error");
  expect(options.headers["apns-expiration"]).toBe("0");
  expect(options.headers["apns-topic"]).toBe("com.tyler.Renfo");
  expect(options.headers["apns-collapse-id"]).toBe(collapse);
  expect(JSON.parse(options.body)).toEqual({aps:{alert:{title:"Renfo",body:"You have new activity."},sound:"default"}});
  expect(options.body).not.toContain("private");
  auth.push(options.headers.authorization);
  const mid=options.headers["apns-id"];
  if(mid===id(2))return new Response(null,{status:200});
  if(mid===id(3))return json({reason:"Unregistered"},410);
  if(mid===id(4))return json({reason:"TooManyRequests"},429);
  if(mid===id(5))return json({reason:"InternalServerError"},500);
  throw Error("fixture interrupted");
 });
 vi.stubGlobal("fetch",fetch);
 const result=await runNotificationDelivery(env,now);
 expect(result).toMatchObject({attempted:5,sent:1,discarded:1,invalid_token:1,retry_throttled:1,retry_server:1,ambiguous:1});
 expect(settlements.map(r=>r.outcome)).toEqual(["sent","invalid_token","retry_throttled","retry_server","ambiguous"]);
 expect(new Set(auth).size).toBe(1);
 const jwt=auth[0].split(" ")[1],parts=jwt.split(".");
 const decode=value=>Buffer.from(value,"base64url");
 expect(JSON.parse(decode(parts[0]))).toEqual({alg:"ES256",kid:"KEYID12345"});
 expect(JSON.parse(decode(parts[1]))).toEqual({iss:"TEAMID1234",iat:now/1000});
 expect(await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pair.publicKey,decode(parts[2]),new TextEncoder().encode(parts[0]+"."+parts[1]))).toBe(true);
 expect([...data.values()].join("")).not.toContain(jwt);
 expect([...data.values()].join("")).not.toContain(token);
 settlements.length=0;
 await runNotificationDelivery(env,now+120000);
 expect(new Set(auth).size).toBe(1);
});
