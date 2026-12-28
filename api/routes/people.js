import { requireAuthenticatedUser } from "../domain/auth.js";
import { meetupRpc } from "../domain/meetups.js";
import { jsonResponse } from "../lib/http.js";
import { readBounded } from "./friends.js";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validID=value=>typeof value==="string"&&uuid.test(value);
const ops=new Set(["state","start","location","stop","stop_all","nearby_start","nearby_state","nearby_stop"]);
const invalid=headers=>jsonResponse(400,{message:"Invalid People request."},headers);
const time=value=>typeof value==="string"&&Number.isFinite(Date.parse(value))?value:null;
const coarse=(value,max)=>typeof value==="number"&&Number.isFinite(value)&&Math.abs(value)<=max&&Math.round(value*1000)/1000===value;
function projectNearby(op,result) {
  if(op==="nearby_stop")return {stopped:result.stopped===true};
  const serverNow=time(result.serverNow),expiresAt=time(result.expiresAt);
  if(!serverNow)throw new Error("Invalid nearby response");
  if(result.token===null)return {token:null,expiresAt:null,serverNow};
  if(typeof result.token!=="string"||result.token.length>8192||! /^[A-Za-z0-9+/]+={0,2}$/.test(result.token)||!expiresAt||Date.parse(expiresAt)<=Date.parse(serverNow)||Date.parse(expiresAt)-Date.parse(serverNow)>20000)throw new Error("Invalid nearby token");
  return {token:result.token,expiresAt,serverNow};
}
function project(result) {
  const serverNow=time(result.serverNow);
  if(!serverNow||!Array.isArray(result.members))throw new Error("Invalid People response");
  return {serverNow,members:result.members.map(member=>{
    if(!validID(member.id)||!validID(member.revision)||typeof member.alias!=="string")throw new Error("Invalid People response");
    const expiresAt=time(member.location?.expiresAt),latitude=member.location?.latitude,longitude=member.location?.longitude;
    const sharing=member.sharing===true&&expiresAt!==null&&Date.parse(expiresAt)>Date.parse(serverNow)&&Date.parse(expiresAt)-Date.parse(serverNow)<=20000&&coarse(latitude,90)&&coarse(longitude,180);
    return {id:member.id,alias:member.alias,avatar_url:`/api/avatars/${member.id}`,revision:member.revision,
      leaseUntil:time(member.leaseUntil),grantUntil:time(member.grantUntil),nearbyRevision:validID(member.nearbyRevision)?member.nearbyRevision:null,sharing,
      location:sharing?{latitude,longitude,expiresAt}:null};
  })};
}
export async function handlePeopleRequest(request,env,corsHeaders) {
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
  if(request.method!=="POST")return jsonResponse(405,{error:"method_not_allowed"},corsHeaders);
  try {
    const auth=await requireAuthenticatedUser(request,env,corsHeaders);
    if(auth.errorResponse)return auth.errorResponse;
    if(!validID(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to use People."},corsHeaders);
    if(env.RENFO_FRIENDS_ENABLED==="false")return jsonResponse(403,{message:"People is not available for this account."},corsHeaders);
    const body=await readBounded(request,12288);
    if(!ops.has(body?.op))return invalid(corsHeaders);
    const {op}=body,args={};
    if(["start","location","stop","nearby_start","nearby_state","nearby_stop"].includes(op)){
      if(!validID(body.targetId)||body.targetId.toLowerCase()===auth.user.id.toLowerCase())return invalid(corsHeaders);
      args.targetId=body.targetId;
    }
    if(["start","location","nearby_start","nearby_state"].includes(op)){
      if(!validID(body.revision))return invalid(corsHeaders);
      args.revision=body.revision;
    }
    if(["nearby_start","nearby_state"].includes(op)){
      if(!validID(body.nearbyRevision))return invalid(corsHeaders);
      args.nearbyRevision=body.nearbyRevision;
    }
    if(op==="nearby_start"){
      if(typeof body.token!=="string"||body.token.length>8192||! /^[A-Za-z0-9+/]+={0,2}$/.test(body.token))return invalid(corsHeaders);
      args.token=body.token;
    }
    if(op==="location"){
      if(!coarse(body.latitude,90)||!coarse(body.longitude,180)||!Number.isInteger(body.ageMs)||body.ageMs<0||body.ageMs>10000)return invalid(corsHeaders);
      Object.assign(args,{latitude:body.latitude,longitude:body.longitude,ageMs:body.ageMs});
    }
    const isNearby=op.startsWith("nearby_");
    const result=await meetupRpc(env,isNearby?"renfo_people_nearby_command":"renfo_people_command",{actor:auth.user.id,op,args});
    if(result?.error){
      const code=result.error,status=code==="pilot_unavailable"?403:code==="not_signed_in"?401:code==="invalid_request"?400:["refresh_required","sharing_unavailable","already_sharing"].includes(code)?409:404;
      return jsonResponse(status,{message:({pilot_unavailable:"People is not available for this account.",refresh_required:"Refresh People before starting again.",sharing_unavailable:"Sharing ended. Start again if you want to share.",already_sharing:"Location sharing is already active. Stop it before restarting."})[code]??"This person is unavailable."},corsHeaders);
    }
    return jsonResponse(200,isNearby?projectNearby(op,result):project(result),corsHeaders);
  }catch{return jsonResponse(503,{message:"People is unavailable. Try again."},corsHeaders);}
}
