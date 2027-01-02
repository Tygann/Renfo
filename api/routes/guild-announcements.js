import { requireAuthenticatedUser } from "../domain/auth.js";
import { meetupRpc } from "../domain/meetups.js";
import { jsonResponse } from "../lib/http.js";
import { readBounded } from "./friends.js";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=x=>typeof x==="string"&&uuid.test(x);
const rev=x=>Number.isSafeInteger(x)&&x>=0&&x<2147483647;
const epoch=x=>typeof x==="string"&&x.length<=40&&Number.isFinite(Date.parse(x))&&/(Z|[+-]\d\d:\d\d)$/.test(x);
export async function handleGuildAnnouncementRequest(request,env,corsHeaders){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return jsonResponse(405,{message:"Method not allowed."},corsHeaders);
 try{
  const auth=await requireAuthenticatedUser(request,env,corsHeaders);
  if(auth.errorResponse)return auth.errorResponse;
  if(!id(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to continue."},corsHeaders);
  const b=await readBounded(request,1024);
  if(!id(b?.guildId)||!["read","enable","disable"].includes(b?.op)||
    (b.op!=="read"&&!id(b.requestId))||(b.op==="enable"&&(!rev(b.revision)||!epoch(b.membershipEpoch))))
    return jsonResponse(400,{message:"Invalid notification preference."},corsHeaders);
  const {op,guildId}=b,args={guildId};
  if(op!=="read")args.requestId=b.requestId;
  if(op==="enable"){args.revision=b.revision;args.membershipEpoch=b.membershipEpoch;}
  const result=await meetupRpc(env,"renfo_guild_announcement_preference",{actor:auth.user.id,op,args});
  if(result?.error){
   const errors={not_signed_in:[401,"Sign in to continue."],invalid_request:[400,"Invalid notification preference."],unavailable:[404,"This guild is unavailable."],refresh_required:[409,"The preference changed. Refresh and try again."]};
   const [status,message]=errors[result.error]??[503,"Announcement preference unavailable. Try again."];
   return jsonResponse(status,{message},corsHeaders);
  }
  if(typeof result?.enabled!=="boolean"||!rev(result.revision)||!epoch(result.membershipEpoch))throw Error("Invalid preference response");
  return jsonResponse(200,{enabled:result.enabled,revision:result.revision,membershipEpoch:result.membershipEpoch},corsHeaders);
 }catch{return jsonResponse(503,{message:"Announcement preference unavailable. Try again."},corsHeaders);}
}
