import { requireAuthenticatedUser } from "../domain/auth.js";
import { meetupRpc } from "../domain/meetups.js";
import { jsonResponse } from "../lib/http.js";
import { readBounded } from "./friends.js";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validID=value=>typeof value==="string"&&uuid.test(value);
const randomInvitation=value=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const roles=new Set(["owner","admin","member"]);
const ops=new Set(["list","detail","create","edit","invite","accept","decline","cancel_invite","leave","resign","block_member","remove","promote","demote","transfer","claim","create_link","preview_link","accept_link","revoke_link"]);
const targetOps=new Set(["invite","cancel_invite","block_member","remove","promote","demote","transfer"]);
const invalid=h=>jsonResponse(400,{message:"Invalid Guilds request."},h);
const text=(v,max,min=0)=>typeof v==="string"&&v.length<=max&&v.trim().length>=min&&![...v].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127);
function guild(g,invite=false){
 if(!validID(g?.id)||!text(g.name,80,1)||!text(g.description,500)||(!invite&&!roles.has(g.role)))throw Error("Invalid Guild");
 if(invite){if(typeof g.expiresAt!=="string"||!Number.isFinite(Date.parse(g.expiresAt)))throw Error("Invalid invite");return {id:g.id,name:g.name,description:g.description,expiresAt:g.expiresAt};}
 return {id:g.id,name:g.name,description:g.description,role:g.role};
}
function member(m,pending=false){
 if(!validID(m?.id)||!text(m.username,100,1)||m.username.includes("@")||(!pending&&!roles.has(m.role)))throw Error("Invalid member");
 if(pending){if(!Number.isFinite(Date.parse(m.expiresAt)))throw Error("Invalid invite");return {id:m.id,username:m.username,expiresAt:m.expiresAt};}
 return {id:m.id,username:m.username,role:m.role,avatar_url:`/api/avatars/${m.id}`};
}
function boundedArray(a,max,map){if(!Array.isArray(a)||a.length>max)throw Error("Invalid Guilds list");return a.map(map);}
export async function handleGuildsRequest(request,env,corsHeaders){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return jsonResponse(405,{error:"method_not_allowed"},corsHeaders);
 try{
  const auth=await requireAuthenticatedUser(request,env,corsHeaders);
  if(auth.errorResponse)return auth.errorResponse;
  if(!validID(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to use Guilds."},corsHeaders);
  let body;
  try { body=await readBounded(request,2048); } catch { return invalid(corsHeaders); }
  if(!ops.has(body?.op))return invalid(corsHeaders);
  const {op}=body,args={};
  if(!["list","create","preview_link"].includes(op)){if(!validID(body.guildId))return invalid(corsHeaders);args.guildId=body.guildId;}
  if(!["list","detail","preview_link"].includes(op)){if(!validID(body.requestId))return invalid(corsHeaders);args.requestId=body.requestId;}
  if(["create_link","preview_link","accept_link","revoke_link"].includes(op)){if(!randomInvitation(body.token))return invalid(corsHeaders);args.token=body.token;}
  if(targetOps.has(op)){if(!validID(body.targetId)||body.targetId.toLowerCase()===auth.user.id.toLowerCase())return invalid(corsHeaders);args.targetId=body.targetId;}
  if(["list","detail"].includes(op)&&body.after!==undefined){if(!validID(body.after))return invalid(corsHeaders);args.after=body.after;}
  if(["create","edit"].includes(op)){
   if(!text(body.name,80,1)||!text(body.description??"",500))return invalid(corsHeaders);
   args.name=body.name.trim();args.description=(body.description??"").trim();
  }
  const result=await meetupRpc(env,"renfo_guild_command",{actor:auth.user.id,op,args});
  if(result?.error){const e={not_signed_in:[401,"Sign in to use Guilds."],invalid_request:[400,"Invalid Guilds request."],unavailable:[404,"That guild or invitation is unavailable."],ownership_required:[409,"Transfer or explicitly relinquish ownership before leaving the guild."],content_rejected:[400,"That text does not meet Guild community standards. Revise it and try again."],limit_reached:[409,"Guild limit reached."],refresh_required:[409,"Refresh Guilds before trying again."],try_later:[429,"Please wait before trying again."]}[result.error]??[503,"Guilds are unavailable. Try again."];return jsonResponse(e[0],{message:e[1]},corsHeaders);}
  if(op==="preview_link")return jsonResponse(200,{invite:guild(result.invite,true)},corsHeaders);
  if(op==="list")return jsonResponse(200,{guilds:boundedArray(result.guilds,20,x=>guild(x)),invites:boundedArray(result.invites,20,x=>guild(x,true)),hasMoreGuilds:result.hasMoreGuilds===true},corsHeaders);
  if(op==="detail")return jsonResponse(200,{guild:guild(result.guild),members:boundedArray(result.members,50,x=>member(x)),hasMoreMembers:result.hasMoreMembers===true,pendingInvites:boundedArray(result.pendingInvites,100,x=>member(x,true)),canClaim:result.canClaim===true},corsHeaders);
  if(result?.ok!==true||!validID(result.guildId))throw Error("Invalid Guilds acknowledgement");
  return jsonResponse(200,{ok:true,guildId:result.guildId},corsHeaders);
 }catch{return jsonResponse(503,{message:"Guilds are unavailable. Try again."},corsHeaders);}
}
