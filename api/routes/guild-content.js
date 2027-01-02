import {requireAuthenticatedUser} from "../domain/auth.js";
import {meetupRpc} from "../domain/meetups.js";
import {jsonResponse} from "../lib/http.js";
import {readBounded} from "./friends.js";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validID=v=>typeof v==="string"&&uuid.test(v);
const str=(v,min,max)=>typeof v==="string"&&v.length<=max&&v.trim().length>=min;
const date=v=>typeof v==="string"&&v.length<=40&&/(Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
const int=v=>Number.isSafeInteger(v)&&v>0;
const bool=v=>typeof v==="boolean";
const choices=new Set(["going","maybe","not_going"]);
const point=v=>v&&typeof v==="object"&&!Array.isArray(v)&&typeof v.latitude==="number"&&Number.isFinite(v.latitude)&&v.latitude>=-90&&v.latitude<=90&&typeof v.longitude==="number"&&Number.isFinite(v.longitude)&&v.longitude>=-180&&v.longitude<=180;
const reactions=new Set(["like","love","cheer"]);
const feedOps=new Set(["list","comments","create","comment","edit","edit_comment","delete","delete_comment","pin","react"]);
const eventOps=new Set(["list","detail","create","edit","cancel","rsvp","clear_rsvp"]);
function validate(body,event){
 const op=body?.op,args={};
 if(!(event?eventOps:feedOps).has(op)||!validID(body.guildId))return null;
 args.guildId=body.guildId;
 const read=event?["list","detail"].includes(op):["list","comments"].includes(op);
 if(!read||event&&op==="detail"){if(!validID(body.itemId))return null;args.itemId=body.itemId;}
 if(!read){if(!validID(body.requestId))return null;args.requestId=body.requestId;}
 if(!event&&["comment","comments"].includes(op)){if(!validID(body.postId))return null;args.postId=body.postId;}
 if(event&&op==="detail"&&body.afterAttendeeId!==undefined){if(!validID(body.afterAttendeeId))return null;args.afterAttendeeId=body.afterAttendeeId;}
 if(event&&op==="list"&&(body.afterId!==undefined||body.afterAt!==undefined)){if(!validID(body.afterId)||!date(body.afterAt))return null;args.afterId=body.afterId;args.afterAt=body.afterAt;}
 if(!event&&read&&(body.beforeId!==undefined||body.beforeAt!==undefined||body.beforePinned!==undefined)){
  if(!validID(body.beforeId)||!date(body.beforeAt)||op==="list"&&!bool(body.beforePinned))return null;
  args.beforeId=body.beforeId;args.beforeAt=body.beforeAt;if(op==="list")args.beforePinned=body.beforePinned;
 }
 if(["edit","edit_comment","cancel"].includes(op)){if(!int(body.revision))return null;args.revision=body.revision;}
 if(!event&&["create","comment","edit","edit_comment"].includes(op)){if(!str(body.body,1,["comment","edit_comment"].includes(op)?2000:4000))return null;args.body=body.body.trim();}
 if(!event&&op==="create"&&body.photoId!==undefined){if(!validID(body.photoId))return null;args.photoId=body.photoId;}
 if(!event&&op==="react"){if(body.reaction!=="none"&&!reactions.has(body.reaction))return null;args.reaction=body.reaction;}
 if(!event&&op==="pin"){if(!bool(body.pinned))return null;args.pinned=body.pinned;}
 if(event&&["create","edit"].includes(op)){
  if(!str(body.title,1,160)||!str(body.meetingSpot,1,500)||!str(body.timezone,1,100)||!int(body.festivalId)||!date(body.startsAt)||!date(body.endsAt))return null;
  Object.assign(args,{title:body.title.trim(),meetingSpot:body.meetingSpot.trim(),timezone:body.timezone,festivalId:body.festivalId,startsAt:body.startsAt,endsAt:body.endsAt});
  if(body.meetingPoint!==undefined){
   if(!point(body.meetingPoint)||body.clearMeetingPoint!==undefined)return null;
   args.meetingPoint={latitude:body.meetingPoint.latitude,longitude:body.meetingPoint.longitude};
  }else if(body.clearMeetingPoint!==undefined){
   if(body.clearMeetingPoint!==true)return null;args.clearMeetingPoint=true;
  }
 }
 if(event&&op==="rsvp"){if(!choices.has(body.response))return null;args.response=body.response;
  if(body.shareResponse!==undefined){if(!bool(body.shareResponse))return null;args.shareResponse=body.shareResponse;}
 }
 return {op,args};
}
function post(x,comment){
 if(!validID(x?.id)||!validID(x.authorId)||!str(x.username,1,100)||!str(x.body,1,comment?2000:4000)||!date(x.createdAt)||!int(x.revision)||!bool(x.canEdit)||!bool(x.canDelete))throw Error("Invalid post");
 const out={id:x.id,authorId:x.authorId,username:x.username,body:x.body,createdAt:x.createdAt,revision:x.revision,canEdit:x.canEdit,canDelete:x.canDelete};
 if(!comment){if(!["post","event"].includes(x.kind)||!bool(x.pinned)||!bool(x.canPin))throw Error("Invalid post");Object.assign(out,{kind:x.kind,pinned:x.pinned,canPin:x.canPin});}
 if(!comment&&x.kind==="post"&&x.photoId!==undefined){if(!validID(x.photoId))throw Error("Invalid photo");out.photoId=x.photoId;}
 if(!comment&&x.kind==="post"&&x.reactions!==undefined){
  const r=x.reactions;
  if(!r||!["like","love","cheer"].every(k=>Number.isSafeInteger(r[k])&&r[k]>=0)||
    (r.mine!==null&&!reactions.has(r.mine)))throw Error("Invalid reactions");
  out.reactions={like:r.like,love:r.love,cheer:r.cheer,mine:r.mine};
 }
 return out;
}
function eventItem(x,detail){
 if(!validID(x?.id)||!str(x.title,1,160)||(x.festivalId!==null&&!int(x.festivalId))||(x.festivalName!==null&&!str(x.festivalName,1,300))||!date(x.startsAt)||!date(x.endsAt)||!str(x.timezone,1,100)||!str(x.meetingSpot,1,500)||!bool(x.cancelled)||!int(x.revision))throw Error("Invalid event");
 const out={id:x.id,title:x.title,festivalId:x.festivalId,festivalName:x.festivalName,startsAt:x.startsAt,endsAt:x.endsAt,timezone:x.timezone,meetingSpot:x.meetingSpot,cancelled:x.cancelled,revision:x.revision};
 if(detail){
  if(!bool(x.canManage)||!bool(x.canReport)||(x.response!==null&&!choices.has(x.response))||!["going","maybe","notGoing"].every(k=>Number.isSafeInteger(x.counts?.[k])&&x.counts[k]>=0))throw Error("Invalid event");
  Object.assign(out,{canManage:x.canManage,canReport:x.canReport,response:x.response,counts:{going:x.counts.going,maybe:x.counts.maybe,notGoing:x.counts.notGoing}});
  // Additive fields are omitted when talking to an older database.
  if(x.meetingPoint!==undefined){if(x.meetingPoint!==null&&!point(x.meetingPoint))throw Error("Invalid meeting point");out.meetingPoint=x.meetingPoint===null?null:{latitude:x.meetingPoint.latitude,longitude:x.meetingPoint.longitude};}
  if(x.attendees!==undefined||x.shareResponse!==undefined||x.moreAttendees!==undefined){
   if(!Array.isArray(x.attendees)||x.attendees.length>100||!bool(x.shareResponse)||!bool(x.moreAttendees))throw Error("Invalid shared RSVP response");
   const attendees=x.attendees.map(v=>{
    if(!validID(v?.id)||!str(v.username,1,100)||v.username.includes("@")||!choices.has(v.response))throw Error("Invalid attendee");
    return {id:v.id,username:v.username,response:v.response};
   });
   if(new Set(attendees.map(v=>v.id.toLowerCase())).size!==attendees.length||x.moreAttendees&&attendees.length!==100)throw Error("Invalid attendee page");
   Object.assign(out,{attendees,shareResponse:x.shareResponse,moreAttendees:x.moreAttendees});
  }
 }
 return out;
}
const errors={not_signed_in:[401,"Sign in to continue."],invalid_request:[400,"Invalid request."],content_rejected:[400,"That text does not meet Guild community standards. Revise it and try again."],unavailable:[404,"This item is unavailable."],refresh_required:[409,"Refresh before trying again."],try_later:[429,"Please wait before trying again."]};
export async function handleGuildContentRequest(request,env,corsHeaders,event=false){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return jsonResponse(405,{message:"Method not allowed."},corsHeaders);
 const auth=await requireAuthenticatedUser(request,env,corsHeaders);
 if(auth.errorResponse)return auth.errorResponse;
 if(!validID(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to continue."},corsHeaders);
 let body;
 try{body=await readBounded(request,20000);}catch{return jsonResponse(400,{message:"Invalid request."},corsHeaders);}
 const validated=validate(body,event);
 if(!validated)return jsonResponse(400,{message:"Invalid request."},corsHeaders);
 try{
  const {op,args}=validated,result=await meetupRpc(env,event?"renfo_guild_event_command":(op==="list"||op==="create"&&args.photoId?"renfo_guild_feed_photos":op==="react"?"renfo_guild_feed_reactions":"renfo_guild_feed_command"),{actor:auth.user.id,op,args});
  if(result?.error){const [status,message]=errors[result.error]??[503,"Unable to load Guilds. Try again."];return jsonResponse(status,{message},corsHeaders);}
  if(op==="list"||op==="comments"){
   if(!Array.isArray(result.items)||result.items.length>20)throw Error("Invalid page");
   return jsonResponse(200,{items:result.items.map(x=>event?eventItem(x,false):post(x,op==="comments"))},corsHeaders);
  }
  if(event&&op==="detail")return jsonResponse(200,{event:eventItem(result.event,true)},corsHeaders);
  if(result?.ok!==true||!validID(result.id))throw Error("Invalid acknowledgement");
  return jsonResponse(200,{ok:true,id:result.id},corsHeaders);
 }catch{return jsonResponse(503,{message:"Unable to load Guilds. Try again."},corsHeaders);}
}
