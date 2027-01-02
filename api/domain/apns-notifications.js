// Provider credentials exist only in approved Worker secrets. The runtime
// gate is separate from the schema/registration code and stays off until the
// actual APNs HTTP/2 route and signed physical-device delivery are verified.
import { meetupRpc } from "./meetups.js";

const encoder=new TextEncoder(),decoder=new TextDecoder();
const tokenPattern=/^[0-9a-f]{32,512}$/;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=value=>typeof value==="string"&&uuid.test(value);
const environments=["development","production"];
const refreshMs=45*60*1000;
function config(env,environment){
  if(!environments.includes(environment)||env.RENFO_APNS_ENABLED!=="true"||env.RENFO_APNS_TRANSPORT_VERIFIED!=="true")return null;
  const prefix=environment==="development"?"RENFO_APNS_DEVELOPMENT_":"RENFO_APNS_PRODUCTION_";
  const keyId=env[prefix+"KEY_ID"],key=env[prefix+"PRIVATE_KEY"],team=env.RENFO_APNS_TEAM_ID,topic=env.RENFO_APNS_TOPIC;
  const kv=env.FESTIVAL_SNAPSHOT_KV;
  if(!/^[A-Z0-9]{10}$/.test(keyId??"")||!/^[A-Z0-9]{10}$/.test(team??"")||topic!=="com.tyler.Renfo"||
    typeof key!=="string"||!/^-----BEGIN PRIVATE KEY-----\s+[A-Za-z0-9+/=\s]+-----END PRIVATE KEY-----\s*$/.test(key)||
    typeof kv?.get!=="function"||typeof kv?.put!=="function")return null;
  return {keyId,key,team,topic,environment,kv,
    host:environment==="development"?"https://api.sandbox.push.apple.com":"https://api.push.apple.com"};
}
export const apnsAvailable=(env,environment)=>config(env,environment)!==null;
function b64bytes(value){return Uint8Array.from(atob(value),char=>char.charCodeAt(0));}
function b64url(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function fromURL(value){return b64bytes(value.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(value.length/4)*4,"="));}
function pkcs8(key){return b64bytes(key.replace("-----BEGIN PRIVATE KEY-----","").replace("-----END PRIVATE KEY-----","").replace(/\s/g,""));}
async function encryptedCacheKey(cfg){
  const digest=await crypto.subtle.digest("SHA-256",pkcs8(cfg.key));
  return crypto.subtle.importKey("raw",digest,"AES-GCM",false,["encrypt","decrypt"]);
}
// A global mutable request cache is inappropriate for Workers. The provider
// JWT is a short-lived service credential, encrypted in the existing private
// KV namespace so cron isolates can reuse it rather than rotate every wake.
async function providerJwt(cfg, now){
  const cacheKey="apns-provider:v1:"+cfg.environment+":"+cfg.team+":"+cfg.keyId;
  const encryption=await encryptedCacheKey(cfg);
  try {
    const stored=await cfg.kv.get(cacheKey);
    if(typeof stored==="string"&&stored.length<4096){
      const {iv,cipher}=JSON.parse(stored);
      const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromURL(iv),additionalData:encoder.encode(cacheKey)},encryption,fromURL(cipher));
      const cached=JSON.parse(decoder.decode(data));
      if(typeof cached.jwt==="string"&&cached.jwt.length<2048&&Number.isSafeInteger(cached.issuedAt)&&cached.issuedAt<=now&&now-cached.issuedAt<refreshMs)
        return cached.jwt;
    }
  }catch{
    // Corrupt/expired/key-rotated cache is unusable; do not leak its data.
  }
  const key=await crypto.subtle.importKey("pkcs8",pkcs8(cfg.key),{name:"ECDSA",namedCurve:"P-256"},false,["sign"]);
  const header=b64url(encoder.encode(JSON.stringify({alg:"ES256",kid:cfg.keyId})));
  const claims=b64url(encoder.encode(JSON.stringify({iss:cfg.team,iat:Math.floor(now/1000)})));
  const body=header+"."+claims;
  const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},key,encoder.encode(body));
  if(signature.byteLength!==64)throw Error("APNs provider signature unavailable");
  const jwt=body+"."+b64url(signature),iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(cacheKey)},encryption,encoder.encode(JSON.stringify({jwt,issuedAt:now})));
  await cfg.kv.put(cacheKey,JSON.stringify({iv:b64url(iv),cipher:b64url(cipher)}),{expirationTtl:3600});
  return jwt;
}

async function sendProvider(cfg,jwt,item,delivery){
  // No sender, guild, event or thread ID, message text, badge count, location,
  // private deep-link, or user information is sent to APNs.
  const payload={aps:{alert:{title:"Renfo",body:"You have new activity."},sound:"default"}};
  let response;
  try {
    response=await fetch(cfg.host+"/3/device/"+delivery.deviceToken,{
      method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),
      headers:{authorization:"bearer "+jwt,"content-type":"application/json",
        "apns-topic":cfg.topic,"apns-push-type":"alert","apns-priority":"10",
        "apns-expiration":"0","apns-id":item.id,"apns-collapse-id":delivery.collapseId},
      body:JSON.stringify(payload),
    });
  }catch{
    // A provider request may have been accepted before the connection failed.
    // No automatic retry for an ambiguous delivery.
    return "ambiguous";
  }
  if(response.ok)return "sent";
  let reason;
  try{reason=(await response.json())?.reason;}catch{/* use only the status */}
  if(response.status===410||response.status===400&&["BadDeviceToken","DeviceTokenNotForTopic"].includes(reason))return "invalid_token";
  if(response.status===429)return "retry_throttled";
  if(response.status>=500)return "retry_server";
  return "discarded";
}

export async function runNotificationDelivery(env,now=Date.now()){
  const providers=new Map(environments.map(e=>[e,config(env,e)]).filter(([,cfg])=>cfg!==null));
  if(providers.size===0)return {enabled:false,attempted:0};
  // Free Workers allow 50 external subrequests per invocation. Ten
  // candidates need at most 31 (claim + preflight + APNs + settle).
  const claims=await meetupRpc(env,"renfo_notification_delivery_command",{op:"claim",args:{limit:10}});
  if(!Array.isArray(claims?.items)||claims.items.length>10||claims.items.some(x=>!id(x?.id)||!id(x.claimId)))throw Error("Invalid notification claim");
  const counts={enabled:true,attempted:0,sent:0,discarded:0,ambiguous:0,invalid_token:0,retry_throttled:0,retry_server:0};
  if(claims.items.length===0)return counts;
  const jwtByEnvironment=new Map();
  // Resolve credentials before preflight transitions anything to sending.
  // A credential/cache error leaves claims reclaimable without a send.
  for(const [environment,cfg] of providers)jwtByEnvironment.set(environment,await providerJwt(cfg,now));
  for(const item of claims.items){
    const delivery=await meetupRpc(env,"renfo_notification_delivery_command",{op:"preflight",args:{id:item.id,claimId:item.claimId}});
    if(delivery?.eligible!==true){counts.discarded++;continue;}
    const cfg=providers.get(delivery.environment);
    let outcome="discarded";
    if(cfg&&typeof delivery.deviceToken==="string"&&tokenPattern.test(delivery.deviceToken)&&delivery.deviceToken.length%2===0&&
      typeof delivery.collapseId==="string"&&/^[0-9a-f]{64}$/.test(delivery.collapseId)){
      counts.attempted++;
      outcome=await sendProvider(cfg,jwtByEnvironment.get(delivery.environment),item,delivery);
    }
    counts[outcome]++;
    const settled=await meetupRpc(env,"renfo_notification_delivery_command",{op:"settle",args:{id:item.id,claimId:item.claimId,outcome}});
    if(settled?.ok!==true&&settled?.eligible!==false)throw Error("Notification settlement unavailable");
  }
  // Fixed metrics only. Neither the key nor device token/body enters logs.
  // Avoid a KV marker write on every 2-minute wake (that would consume
  // most of the shared free write allowance). Use sanitized runtime metrics.
  console.log(JSON.stringify({event:"renfo_notification_delivery",...counts}));
  return counts;
}
