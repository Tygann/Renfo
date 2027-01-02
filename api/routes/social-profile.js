import {requireAuthenticatedUser} from "../domain/auth.js";
import {meetupRpc} from "../domain/meetups.js";
import {jsonResponse} from "../lib/http.js";
import {readBounded} from "./friends.js";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=x=>typeof x==="string"&&uuid.test(x);
const int=x=>Number.isSafeInteger(x)&&x>0&&x<=2147483647;
const revision=x=>Number.isSafeInteger(x)&&x>=0&&x<2147483647;
const str=(x,max)=>typeof x==="string"&&x.length<=max;
const bool=x=>typeof x==="boolean";
const reportReasons=new Set(["harassment","objectionable","spam","other"]);
function command(body){
 const op=body?.op,args={};
 if(!["read","save","hide","friend","report","reports","resolve"].includes(op))return null;
 if(op==="friend"||op==="report"){
  if(!id(body.targetId))return null;args.targetId=body.targetId;
 }
 if(op==="report"){
  if(!revision(body.revision)||!reportReasons.has(body.reason))return null;
  Object.assign(args,{revision:body.revision,reason:body.reason});
 }
 if(op==="resolve"){
  if(!id(body.reportId)||!["dismiss","remove"].includes(body.action))return null;
  Object.assign(args,{reportId:body.reportId,action:body.action});
 }
 if(op==="save"){
  if(!id(body.requestId)||!revision(body.revision)||!str(body.persona,60)||!str(body.interests,160)||
    (body.homeFaireId!==null&&!int(body.homeFaireId))||!Array.isArray(body.favoriteFaireIds)||
    body.favoriteFaireIds.length>10||!body.favoriteFaireIds.every(int)||new Set(body.favoriteFaireIds).size!==body.favoriteFaireIds.length||
    !bool(body.shareProfile)||!bool(body.shareVisitHistory)||(body.shareVisitHistory&&!body.shareProfile))return null;
  Object.assign(args,{requestId:body.requestId,revision:body.revision,persona:body.persona.trim(),interests:body.interests.trim(),
   homeFaireId:body.homeFaireId,favoriteFaireIds:[...body.favoriteFaireIds].sort((a,b)=>a-b),shareProfile:body.shareProfile,shareVisitHistory:body.shareVisitHistory});
 }
 return {op,args};
}
function faire(x){
 if(!int(x?.id)||!str(x.name,300)||!x.name.trim())throw Error("Invalid faire reference");
 return {id:x.id,name:x.name};
}
function project(x,own){
 if(!own&&x===null)return null;
 if(!x||!revision(x.revision)||!str(x.persona,60)||!str(x.interests,160)||
    !Array.isArray(x.favoriteFaires)||x.favoriteFaires.length>10)throw Error("Invalid profile");
 const out={revision:x.revision,persona:x.persona,interests:x.interests,homeFaire:x.homeFaire===null?null:faire(x.homeFaire),favoriteFaires:x.favoriteFaires.map(faire)};
 if(own){
  if(!bool(x.shareProfile)||!bool(x.shareVisitHistory)||(x.shareVisitHistory&&!x.shareProfile))throw Error("Invalid privacy preference");
  Object.assign(out,{shareProfile:x.shareProfile,shareVisitHistory:x.shareVisitHistory});
 }
 if(x.visits!==undefined){
  if((own&&!x.shareVisitHistory)||!Array.isArray(x.visits)||x.visits.length>50)throw Error("Invalid visits");
  out.visits=x.visits.map(v=>{
   if(!Number.isSafeInteger(v.year)||v.year<1500||v.year>2100)throw Error("Invalid visit year");
   return {...faire(v),year:v.year};
  });
 }
 return out;
}
const errors={not_signed_in:[401,"Sign in to continue."],invalid_request:[400,"Check the profile fields and try again."],content_rejected:[400,"Please revise the profile text."],refresh_required:[409,"The profile has changed. Refresh before editing or reporting it."],unavailable:[404,"This profile is unavailable."],try_later:[429,"Please wait before trying again."]};
export async function handleSocialProfileRequest(request,env,corsHeaders){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return jsonResponse(405,{message:"Method not allowed."},corsHeaders);
 try{
  const auth=await requireAuthenticatedUser(request,env,corsHeaders);
  if(auth.errorResponse)return auth.errorResponse;
  if(!id(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to continue."},corsHeaders);
  const parsed=command(await readBounded(request,4096));
  if(!parsed)return jsonResponse(400,{message:"Check the profile fields and try again."},corsHeaders);
  const {op,args}=parsed;
  const result=await meetupRpc(env,"renfo_social_profile_command",{actor:auth.user.id,op,args});
  if(result?.error){const [status,message]=errors[result.error]??[503,"Profile unavailable. Try again."];return jsonResponse(status,{message},corsHeaders);}
  if(op==="report"||op==="resolve"){
   if(result?.ok!==true)throw Error("Invalid acknowledgement");
   return jsonResponse(200,{ok:true},corsHeaders);
  }
  if(op==="reports"){
   if(!Array.isArray(result?.reports)||result.reports.length>20)throw Error("Invalid reports");
   return jsonResponse(200,{reports:result.reports.map(r=>{
    if(!id(r?.id)||!reportReasons.has(r.reason)||!str(r.snapshot,222)||!str(r.createdAt,40)||!Number.isFinite(Date.parse(r.createdAt)))throw Error("Invalid report");
    return {id:r.id,reason:r.reason,snapshot:r.snapshot,createdAt:r.createdAt};
   })},corsHeaders);
  }
  return jsonResponse(200,{profile:project(result?.profile,op!=="friend")},corsHeaders);
 }catch{return jsonResponse(503,{message:"Profile unavailable. Try again."},corsHeaders);}
}
