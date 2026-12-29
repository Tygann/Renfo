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
const feedOps=new Set(["list","comments","create","comment","edit","edit_comment","delete","delete_comment","pin"]);
function validate(body){
 const op=body?.op,args={};
 if(!feedOps.has(op)||!validID(body.guildId))return null;
 args.guildId=body.guildId;
 const read=["list","comments"].includes(op);
 if(!read){if(!validID(body.itemId))return null;args.itemId=body.itemId;}
 if(!read){if(!validID(body.requestId))return null;args.requestId=body.requestId;}
 if(["comment","comments"].includes(op)){if(!validID(body.postId))return null;args.postId=body.postId;}
 if(read&&(body.beforeId!==undefined||body.beforeAt!==undefined||body.beforePinned!==undefined)){
  if(!validID(body.beforeId)||!date(body.beforeAt)||op==="list"&&!bool(body.beforePinned))return null;
  args.beforeId=body.beforeId;args.beforeAt=body.beforeAt;if(op==="list")args.beforePinned=body.beforePinned;
 }
 if(["edit","edit_comment","cancel"].includes(op)){if(!int(body.revision))return null;args.revision=body.revision;}
 if(["create","comment","edit","edit_comment"].includes(op)){if(!str(body.body,1,["comment","edit_comment"].includes(op)?2000:4000))return null;args.body=body.body.trim();}
 if(op==="pin"){if(!bool(body.pinned))return null;args.pinned=body.pinned;}
 return {op,args};
}
function post(x,comment){
 if(!validID(x?.id)||!validID(x.authorId)||!str(x.username,1,100)||!str(x.body,1,comment?2000:4000)||!date(x.createdAt)||!int(x.revision)||!bool(x.canEdit)||!bool(x.canDelete))throw Error("Invalid post");
 const out={id:x.id,authorId:x.authorId,username:x.username,body:x.body,createdAt:x.createdAt,revision:x.revision,canEdit:x.canEdit,canDelete:x.canDelete};
 if(!comment){if(!["post","event"].includes(x.kind)||!bool(x.pinned)||!bool(x.canPin))throw Error("Invalid post");Object.assign(out,{kind:x.kind,pinned:x.pinned,canPin:x.canPin});}
 return out;
}
const errors={not_signed_in:[401,"Sign in to continue."],invalid_request:[400,"Invalid request."],content_rejected:[400,"That text does not meet Guild community standards. Revise it and try again."],unavailable:[404,"This item is unavailable."],refresh_required:[409,"Refresh before trying again."],try_later:[429,"Please wait before trying again."]};
export async function handleGuildContentRequest(request,env,corsHeaders){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return jsonResponse(405,{message:"Method not allowed."},corsHeaders);
 const auth=await requireAuthenticatedUser(request,env,corsHeaders);
 if(auth.errorResponse)return auth.errorResponse;
 if(!validID(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to continue."},corsHeaders);
 let body;
 try{body=await readBounded(request,20000);}catch{return jsonResponse(400,{message:"Invalid request."},corsHeaders);}
 const validated=validate(body);
 if(!validated)return jsonResponse(400,{message:"Invalid request."},corsHeaders);
 try{
  const {op,args}=validated,result=await meetupRpc(env,"renfo_guild_feed_command",{actor:auth.user.id,op,args});
  if(result?.error){const [status,message]=errors[result.error]??[503,"Unable to load Guilds. Try again."];return jsonResponse(status,{message},corsHeaders);}
  if(op==="list"||op==="comments"){
   if(!Array.isArray(result.items)||result.items.length>20)throw Error("Invalid page");
   return jsonResponse(200,{items:result.items.map(x=>post(x,op==="comments"))},corsHeaders);
  }
  if(result?.ok!==true||!validID(result.id))throw Error("Invalid acknowledgement");
  return jsonResponse(200,{ok:true,id:result.id},corsHeaders);
 }catch{return jsonResponse(503,{message:"Unable to load Guilds. Try again."},corsHeaders);}
}
