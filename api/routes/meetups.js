import { requireAuthenticatedUser } from "../domain/auth.js";
import { meetupRpc } from "../domain/meetups.js";
import { jsonResponse } from "../lib/http.js";
import { readBounded } from "./friends.js";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ops=new Set(["list","create","invite","join","preview","state","start","location","stop","leave","close","remove","nearby_start","nearby_state","nearby_stop"]);
const invalid=(headers)=>jsonResponse(400,{message:"Invalid meetup request."},headers);
const time=value=>typeof value==="string"&&Number.isFinite(Date.parse(value))?value:null;
function requireId(value) {if(typeof value!=="string"||!uuid.test(value))throw new Error("Invalid identity");return value;}
function summary(row) {return {id:requireId(row.id),name:String(row.name),expiresAt:time(row.expiresAt)};}
function project(op,result) {
  if(op==="preview")return {...summary(result),inviteId:requireId(result.inviteId),serverNow:time(result.serverNow),members:result.members.map(m=>({id:requireId(m.id),alias:String(m.alias),avatar_url:typeof m.avatar_url==="string"&&/^\/api\/avatars\/[0-9a-f-]{36}$/i.test(m.avatar_url)?m.avatar_url:null,sharing:false,location:null}))};
  if(op==="list")return {groups:result.groups.map(summary),invitations:result.invitations.map(i=>({...summary(i),groupId:requireId(i.groupId),invitedBy:String(i.invitedBy)})),serverNow:time(result.serverNow)};
  if(["nearby_start","nearby_state"].includes(op))return {token:typeof result.token==="string"?result.token:null,expiresAt:time(result.expiresAt),serverNow:time(result.serverNow)};
  if(op==="nearby_stop")return {stopped:result.stopped===true};
  if(["close","leave"].includes(op))return {closed:result.closed===true};
  return {...summary(result),isOwner:result.isOwner===true,memberId:requireId(result.memberId),revision:requireId(result.revision),nearbyRevision:requireId(result.nearbyRevision),leaseUntil:time(result.leaseUntil),serverNow:time(result.serverNow),members:result.members.map(m=>({id:requireId(m.id),alias:String(m.alias),avatar_url:typeof m.avatar_url==="string"&&/^\/api\/avatars\/[0-9a-f-]{36}$/i.test(m.avatar_url)?m.avatar_url:null,sharing:m.sharing===true,location:m.location?{latitude:Number(m.location.latitude),longitude:Number(m.location.longitude),expiresAt:time(m.location.expiresAt)}:null}))};
}
async function digest(token) {return [...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)))].map(b=>b.toString(16).padStart(2,"0")).join("");}
function coarse(value,max) {return typeof value==="number"&&Number.isFinite(value)&&Math.abs(value)<=max&&Math.round(value*1000)/1000===value;}
export async function handleMeetupsRequest(request,env,corsHeaders) {
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
  if(request.method!=="POST")return jsonResponse(405,{error:"method_not_allowed"},corsHeaders);
  try {
    const auth=await requireAuthenticatedUser(request,env,corsHeaders);if(auth.errorResponse)return auth.errorResponse;
    if(!uuid.test(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to use meetups."},corsHeaders);
    if(env.RENFO_FRIENDS_PILOT_ENABLED!=="true")return jsonResponse(403,{message:"Meetups are not available for this account."},corsHeaders);
    const body=await readBounded(request,12288);if(!ops.has(body?.op))return invalid(corsHeaders);
    const {op}=body;const args={};
    if(!["list","join","preview"].includes(op)){if(!uuid.test(body.groupId))return invalid(corsHeaders);args.groupId=body.groupId;}
    if(op==="create") {if(typeof body.name!=="string"||!body.name.trim()||body.name.length>60)return invalid(corsHeaders);args.name=body.name.trim();}
    if(op==="invite"||op==="join"||op==="preview") {
      if((op==="join"||op==="preview")&&uuid.test(body.inviteId))args.inviteId=body.inviteId;
      else {if(typeof body.inviteToken!=="string"||!/^[a-f0-9]{32}$/i.test(body.inviteToken))return invalid(corsHeaders);args.digest=await digest(body.inviteToken);}
      if(op==="invite"){if(!uuid.test(body.targetId))return invalid(corsHeaders);args.targetId=body.targetId;}
    }
    if(["start","location","nearby_start","nearby_state"].includes(op)){if(!uuid.test(body.revision))return invalid(corsHeaders);args.revision=body.revision;}
    if(["remove","nearby_start","nearby_state"].includes(op)){if(!uuid.test(body.peerId))return invalid(corsHeaders);args.peerId=body.peerId;}
    if(["nearby_start","nearby_state"].includes(op)){if(!uuid.test(body.nearbyRevision))return invalid(corsHeaders);args.nearbyRevision=body.nearbyRevision;}
    if(op==="nearby_start"){if(typeof body.token!=="string"||body.token.length>8192||!/^\S+$/.test(body.token)||! /^[A-Za-z0-9+/]+={0,2}$/.test(body.token))return invalid(corsHeaders);args.token=body.token;}
    if(op==="location") {
      if(!coarse(body.latitude,90)||!coarse(body.longitude,180)||!Number.isInteger(body.ageMs)||body.ageMs<0||body.ageMs>10000)return invalid(corsHeaders);
      Object.assign(args,{latitude:body.latitude,longitude:body.longitude,ageMs:body.ageMs});
    }
    const result=op==="preview" ? await meetupRpc(env,"renfo_meetup_preview",{actor:auth.user.id,args}) : await meetupRpc(env,"renfo_meetup_command",{actor:auth.user.id,op,args});
    if(result?.error){const code=result.error;const status=code==="pilot_unavailable"?403:code==="try_later"?429:["sharing_unavailable","refresh_required","limit_reached","already_joined"].includes(code)?409:code==="invalid_request"?400:code==="not_signed_in"?401:404;return jsonResponse(status,{message:({pilot_unavailable:"Meetups are not available for this account.",sharing_unavailable:"Sharing ended. Start again when both friends are available.",refresh_required:"Refresh the meetup before trying again.",limit_reached:"Meetup limit reached.",already_joined:"Your friend has already joined.",try_later:"Please wait before trying again."})[code]??"This meetup or invitation is unavailable."},corsHeaders);}
    return jsonResponse(200,project(op,result),corsHeaders);
  } catch { return jsonResponse(503,{message:"Meetups are unavailable. Try again."},corsHeaders); }
}
