import {requireAuthenticatedUser} from "../domain/auth.js";
import {meetupRpc} from "../domain/meetups.js";
import {jsonResponse} from "../lib/http.js";
import {readBounded} from "./friends.js";
import {validGuildTag} from "../domain/guild-identity.js";
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const id=v=>typeof v==="string"&&uuid.test(v);
const kinds=["guild","member","post","comment","event"];
const reasons=["harassment","objectionable","spam","other"];
const errors={not_signed_in:[401,"Sign in to continue."],not_authorized:[403,"Access unavailable."],unavailable:[404,"This item is unavailable."],invalid_request:[400,"Invalid request."],refresh_required:[409,"Refresh before trying again."],try_later:[429,"Please wait before trying again."]};
export async function handleGuildReportRequest(request,env,corsHeaders){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return jsonResponse(405,{message:"Method not allowed."},corsHeaders);
 try{
  const auth=await requireAuthenticatedUser(request,env,corsHeaders);
  if(auth.errorResponse)return auth.errorResponse;
  if(!id(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to continue."},corsHeaders);
  let body;try{body=await readBounded(request,2048);}catch{return jsonResponse(400,{message:"Invalid request."},corsHeaders);}
  let args={},op=body?.op??"report";
  if(op==="report"){
   if(!id(body.guildId)||!id(body.targetId)||!id(body.requestId)||!kinds.includes(body.kind)||!reasons.includes(body.reason))return jsonResponse(400,{message:"Invalid report."},corsHeaders);
   args={guildId:body.guildId,targetId:body.targetId,requestId:body.requestId,kind:body.kind,reason:body.reason};
  }else if(op==="report_badge"){
   if(!id(body.targetId)||!id(body.requestId)||body.guildId!==undefined||!validGuildTag(body.observedTag)||!reasons.includes(body.reason))return jsonResponse(400,{message:"Invalid report."},corsHeaders);
   args={targetId:body.targetId,requestId:body.requestId,observedTag:body.observedTag.toUpperCase(),reason:body.reason};
  }else if(op==="resolve"){
   if(!id(body.reportId)||!["dismiss","remove"].includes(body.action))return jsonResponse(400,{message:"Invalid resolution."},corsHeaders);
   args={reportId:body.reportId,action:body.action};
  }else if(op!=="list")return jsonResponse(400,{message:"Invalid request."},corsHeaders);
  const data=await meetupRpc(env,op==="report_badge"?"renfo_guild_badge_report":"renfo_guild_report_command",{actor:auth.user.id,op,args});
  if(data?.error){const [status,message]=errors[data.error]??[503,"Unable to process the report. Try again."];return jsonResponse(status,{message},corsHeaders);}
  if(op==="list"){
   if(!Array.isArray(data?.items)||data.items.length>20)throw Error("Invalid queue");
   const items=data.items.map(x=>{if(!id(x.id)||!kinds.includes(x.kind)||!reasons.includes(x.reason)||typeof x.createdAt!=="string"||typeof x.guildName!=="string"||!(x.content===null||typeof x.content==="string"))throw Error("Invalid report");return {id:x.id,kind:x.kind,reason:x.reason,createdAt:x.createdAt,guildName:x.guildName,content:x.content,...(x.badgeOnly===true?{badgeOnly:true}:{})};});
   return jsonResponse(200,{items},corsHeaders);
  }
  if(data?.ok!==true||!id(data.id))throw Error("Invalid acknowledgement");
  return jsonResponse(200,{ok:true,id:data.id},corsHeaders);
 }catch{return jsonResponse(503,{message:"Unable to process the report. Try again."},corsHeaders);}
}
