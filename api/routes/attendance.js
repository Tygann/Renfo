import {requireAuthenticatedUser} from "../domain/auth.js";
import {meetupRpc} from "../domain/meetups.js";
import {jsonResponse} from "../lib/http.js";
import {readBounded} from "./friends.js";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validID=v=>typeof v==="string"&&uuid.test(v);
const int=v=>Number.isSafeInteger(v)&&v>0;
const day=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+"T00:00:00Z"));
const visibility=new Set(["private","friends"]);
const operations=new Set(["list","set","remove"]);
const errors={not_signed_in:[401,"Sign in to use attendance plans."],unavailable:[404,"This plan or festival is unavailable."],invalid_request:[400,"Invalid attendance request."],try_later:[429,"Please wait before trying again."],refresh_required:[409,"The schedule changed. Refresh before trying again."],limit_reached:[409,"You've reached the attendance plan limit."]};
function slot(value){
 if(!validID(value?.seasonId)||(value.openingId!==null&&!int(value.openingId)))throw Error("Invalid attendance slot");
 return {seasonId:value.seasonId,openingId:value.openingId};
}
const slotKey=value=>value.seasonId.toLowerCase()+":"+(value.openingId??"season");
function project(result,actor){
 if(!Array.isArray(result?.choices)||result.choices.length>400||!Array.isArray(result.mine)||result.mine.length>64||!Array.isArray(result.friends)||result.friends.length>400)throw Error("Invalid attendance response");
 const choices=result.choices.map(v=>{
  if(typeof v.label!=="string"||!v.label.trim()||v.label.length>200||!day(v.startDate)||!day(v.endDate)||v.startDate>v.endDate)throw Error("Invalid attendance choice");
  return {...slot(v),label:v.label,startDate:v.startDate,endDate:v.endDate};
 });
 const slots=new Set(choices.map(slotKey));
 if(slots.size!==choices.length)throw Error("Duplicate attendance slot");
 const mine=result.mine.map(v=>{
   const key=slotKey(slot(v));
   if(!slots.has(key)||!visibility.has(v.visibility))throw Error("Invalid attendance plan");
   return {...slot(v),visibility:v.visibility};
 });
 if(new Set(mine.map(slotKey)).size!==mine.length)throw Error("Duplicate attendance plan");
 const friends=result.friends.map(v=>{
   if(!slots.has(slotKey(slot(v)))||!validID(v.id)||v.id.toLowerCase()===actor.toLowerCase()||
       typeof v.username!=="string"||!v.username.trim()||v.username.length>100||v.username.includes("@"))throw Error("Invalid attendance friend");
   return {...slot(v),id:v.id,username:v.username,avatar_url:`/api/avatars/${v.id}`};
 });
 if(new Set(friends.map(v=>v.id.toLowerCase()+":"+slotKey(v))).size!==friends.length)throw Error("Duplicate friend plan");
 return {choices,mine,friends};
}

export async function handleAttendanceRequest(request,env,corsHeaders){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return jsonResponse(405,{message:"Method not allowed."},corsHeaders);
 try{
  const auth=await requireAuthenticatedUser(request,env,corsHeaders);
  if(auth.errorResponse)return auth.errorResponse;
  if(!validID(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to use attendance plans."},corsHeaders);
  if(env.RENFO_FRIENDS_ENABLED==="false")return jsonResponse(403,{message:"Attendance plans are unavailable."},corsHeaders);
  const body=await readBounded(request,4096);
  if(!operations.has(body?.op)||!int(body.festivalId))return jsonResponse(400,{message:"Invalid attendance request."},corsHeaders);
  const {op}=body,args={festivalId:body.festivalId};
  if(op!=="list"){
   if(!validID(body.seasonId)||!validID(body.requestId)||(body.openingId!==null&&body.openingId!==undefined&&!int(body.openingId)))return jsonResponse(400,{message:"Invalid attendance request."},corsHeaders);
   Object.assign(args,{seasonId:body.seasonId,openingId:body.openingId??null,requestId:body.requestId});
   if(op==="set"){
    if(!visibility.has(body.visibility)||!day(body.startDate)||!day(body.endDate)||body.startDate>body.endDate)return jsonResponse(400,{message:"Invalid attendance request."},corsHeaders);
    Object.assign(args,{visibility:body.visibility,startDate:body.startDate,endDate:body.endDate});
   }
  }
  const result=await meetupRpc(env,"renfo_attendance_command",{actor:auth.user.id,op,args});
  if(result?.error){const [status,message]=errors[result.error]??[503,"Unable to load attendance plans. Try again."];return jsonResponse(status,{message},corsHeaders);}
  return jsonResponse(200,project(result,auth.user.id),corsHeaders);
 }catch{return jsonResponse(503,{message:"Unable to load attendance plans. Try again."},corsHeaders);}
}
