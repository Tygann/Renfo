import { requireAuthenticatedUser } from "../domain/auth.js";
import { meetupRpc } from "../domain/meetups.js";
import { jsonResponse } from "../lib/http.js";
import { guildCrests, guildEmblemColors, guildEmblemShapes, validGuildTag, projectGuildBadge, projectGuildEmblem } from "../domain/guild-identity.js";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validID=value=>typeof value==="string"&&uuid.test(value);
const randomInvitation=value=>typeof value==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const roles=new Set(["owner","admin","member"]);
const ops=new Set(["list","detail","create","edit","edit_guild_details","set_member_title","invite","accept","decline","cancel_invite","leave","resign","block_member","remove","promote","demote","transfer","claim","create_link","preview_link","accept_link","revoke_link","tag_availability","set_identity","set_primary","set_badge_visibility","own_badge"]);
// Explicit aliases keep new writes fail-closed on an older deployed Worker.
// Only the internal command uses the stable legacy operation/receipt name.
const emblemOps=new Map([["create_with_emblem","create"],["set_identity_with_emblem","set_identity"]]);
const targetOps=new Set(["invite","cancel_invite","block_member","remove","promote","demote","transfer"]);
const invalid=h=>jsonResponse(400,{message:"Invalid Guilds request."},h);
const text=(v,max,min=0)=>typeof v==="string"&&v.length<=max&&v.trim().length>=min&&![...v].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127);
// The unified editor carries both old and new metadata snapshots. Bound its
// UTF-8 body separately while keeping the historical 2048-byte limit exact
// for every older operation (including whitespace in the original request).
async function readGuildCommand(request){
 const reader=request.body?.getReader();if(!reader)return null;
 let size=0,raw="";const decoder=new TextDecoder();
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8192){await reader.cancel();return null;}raw+=decoder.decode(value,{stream:true});}
 let body;try{body=JSON.parse(raw+decoder.decode());}catch{return null;}
 return size>2048&&body?.op!=="edit_guild_details"?null:body;
}
const detailsKeys=new Set(["op","requestId","guildId","name","description","expectedName","expectedDescription","identity"]);
// Count Unicode scalar values as PostgreSQL char_length does. Trim Zs
// spaces only, rejecting control/format characters before normalization.
const titleKeys=new Set(["op","requestId","guildId","targetId","title","expectedTitle"]);
function normalizedTitle(value){
 if(value===null)return {valid:true,value:null};
 if(typeof value!=="string"||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(value))return {valid:false};
 const title=value.replace(/^\p{Zs}+|\p{Zs}+$/gu,"");
 return [...title].length<=24?{valid:true,value:title||null}:{valid:false};
}
const identityKeys=new Set(["tag","crest","emblemColor","emblemShape","expectedTag","expectedCrest","expectedEmblemColor","expectedEmblemShape"]);
const expectedVisualKeys=["expectedCrest","expectedEmblemColor","expectedEmblemShape"];
function detailsIdentity(value){
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).some(key=>!identityKeys.has(key)))return null;
 if(!validGuildTag(value.tag)||!guildCrests.has(value.crest)||!guildEmblemColors.has(value.emblemColor)||!guildEmblemShapes.has(value.emblemShape)||!Object.hasOwn(value,"expectedTag"))return null;
 const result={tag:value.tag.toUpperCase(),crest:value.crest,emblemColor:value.emblemColor,emblemShape:value.emblemShape,expectedTag:value.expectedTag};
 if(value.expectedTag===null){if(expectedVisualKeys.some(key=>Object.hasOwn(value,key)))return null;}
 else{
  if(!validGuildTag(value.expectedTag)||value.expectedTag!==value.expectedTag.toUpperCase()||!guildCrests.has(value.expectedCrest)||!guildEmblemColors.has(value.expectedEmblemColor)||!guildEmblemShapes.has(value.expectedEmblemShape))return null;
  Object.assign(result,{expectedCrest:value.expectedCrest,expectedEmblemColor:value.expectedEmblemColor,expectedEmblemShape:value.expectedEmblemShape});
 }
 return result;
}
function guild(g,invite=false){
 if(!validID(g?.id)||!text(g.name,80,1)||!text(g.description,500)||(!invite&&!roles.has(g.role)))throw Error("Invalid Guild");
 if(invite){if(typeof g.expiresAt!=="string"||!Number.isFinite(Date.parse(g.expiresAt)))throw Error("Invalid invite");return {id:g.id,name:g.name,description:g.description,expiresAt:g.expiresAt};}
 const identity={};
 if(g.tag!==undefined&&g.tag!==null){const emblem=projectGuildEmblem(g);if(!validGuildTag(g.tag)||g.tag!==g.tag.toUpperCase()||!emblem)throw Error("Invalid Guild identity");Object.assign(identity,{tag:g.tag,...emblem});}
 if(g.tagChangedAt!==undefined&&g.tagChangedAt!==null){if(!Number.isFinite(Date.parse(g.tagChangedAt)))throw Error("Invalid tag date");identity.tagChangedAt=g.tagChangedAt;}
 return {id:g.id,name:g.name,description:g.description,role:g.role,...identity};
}
function member(m,pending=false){
 if(!validID(m?.id)||!text(m.username,100,1)||m.username.includes("@")||(!pending&&!roles.has(m.role)))throw Error("Invalid member");
 if(pending){if(!Number.isFinite(Date.parse(m.expiresAt)))throw Error("Invalid invite");return {id:m.id,username:m.username,expiresAt:m.expiresAt};}
 const title=normalizedTitle(m.title??null);
 if(!title.valid||(m.title!==undefined&&m.title!==title.value))throw Error("Invalid member title");
 return {id:m.id,username:m.username,role:m.role,avatar_url:`/api/avatars/${m.id}`,...(title.value!==null?{title:title.value}:{})};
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
  try { body=await readGuildCommand(request); } catch { return invalid(corsHeaders); }
  if(!ops.has(body?.op)&&!emblemOps.has(body?.op))return invalid(corsHeaders);
  const emblemWrite=emblemOps.has(body.op),op=emblemOps.get(body.op)??body.op,args={};
  if(emblemWrite){
   if(!Object.hasOwn(body,"emblemColor")||!Object.hasOwn(body,"emblemShape")||!guildEmblemColors.has(body.emblemColor)||!guildEmblemShapes.has(body.emblemShape))return invalid(corsHeaders);
   args.emblemColor=body.emblemColor;args.emblemShape=body.emblemShape;
  }else if(Object.hasOwn(body,"emblemColor")||Object.hasOwn(body,"emblemShape"))return invalid(corsHeaders);
  if(!["list","create","preview_link","tag_availability","set_primary","set_badge_visibility","own_badge"].includes(op)){if(!validID(body.guildId))return invalid(corsHeaders);args.guildId=body.guildId;}
  if(!["list","detail","preview_link","tag_availability","own_badge"].includes(op)){if(!validID(body.requestId))return invalid(corsHeaders);args.requestId=body.requestId;}
  if(["create_link","preview_link","accept_link","revoke_link"].includes(op)){if(!randomInvitation(body.token))return invalid(corsHeaders);args.token=body.token;}
  if(targetOps.has(op)){if(!validID(body.targetId)||body.targetId.toLowerCase()===auth.user.id.toLowerCase())return invalid(corsHeaders);args.targetId=body.targetId;}
  if(op==="set_member_title"){
   if(Object.keys(body).some(key=>!titleKeys.has(key))||!validID(body.targetId)||!Object.hasOwn(body,"title")||!Object.hasOwn(body,"expectedTitle"))return invalid(corsHeaders);
   const title=normalizedTitle(body.title),expected=normalizedTitle(body.expectedTitle);
   if(!title.valid||!expected.valid||expected.value!==body.expectedTitle)return invalid(corsHeaders);
   Object.assign(args,{targetId:body.targetId,title:title.value,expectedTitle:expected.value});
  }
  if(["list","detail"].includes(op)&&body.after!==undefined){if(!validID(body.after))return invalid(corsHeaders);args.after=body.after;}
  if(["create","edit"].includes(op)){
   if(!text(body.name,80,1)||!text(body.description??"",500))return invalid(corsHeaders);
   args.name=body.name.trim();args.description=(body.description??"").trim();
  }
  if(op==="edit_guild_details"){
   if(Object.keys(body).some(key=>!detailsKeys.has(key))||!text(body.name,80,1)||!text(body.description,500)||!text(body.expectedName,80,1)||!text(body.expectedDescription,500))return invalid(corsHeaders);
   Object.assign(args,{name:body.name.trim(),description:body.description.trim(),expectedName:body.expectedName,expectedDescription:body.expectedDescription});
   if(Object.hasOwn(body,"identity")){const identity=detailsIdentity(body.identity);if(!identity)return invalid(corsHeaders);args.identity=identity;}
  }
  if(op==="set_primary"&&body.guildId!==undefined&&body.guildId!==null){if(!validID(body.guildId))return invalid(corsHeaders);args.guildId=body.guildId;}
  if(op==="set_badge_visibility"){if(typeof body.visible!=="boolean"||(body.visible&&!validID(body.guildId)))return invalid(corsHeaders);args.visible=body.visible;if(validID(body.guildId))args.guildId=body.guildId;}
  if(op==="tag_availability"||op==="set_identity"||(op==="create"&&(emblemWrite||body.tag!==undefined))){
   if(!validGuildTag(body.tag))return invalid(corsHeaders);args.tag=body.tag.toUpperCase();
   if(op!=="tag_availability"){if(!guildCrests.has(body.crest))return invalid(corsHeaders);args.crest=body.crest;}
   if(op==="set_identity"){if((emblemWrite&&body.expectedTag==="")||(body.expectedTag!==null&&body.expectedTag!==""&&!validGuildTag(body.expectedTag)))return invalid(corsHeaders);args.expectedTag=body.expectedTag===null||body.expectedTag===""?null:body.expectedTag.toUpperCase();}
  }
  const result=await meetupRpc(env,["detail","set_member_title"].includes(op)?"renfo_guild_member_titles":op==="edit_guild_details"?"renfo_guild_edit_details":emblemWrite?"renfo_guild_emblem_command":"renfo_guild_identity_command",{actor:auth.user.id,op,args});
  if(result?.error){const e={invalid_tag:[400,"Enter a different tag: 3–6 letters or digits, starting with a letter."],tag_unavailable:[409,"That tag is unavailable. Choose another."],tag_rename_wait:[409,"A tag can be changed once every 24 hours. Emblem changes are still available."],tag_required:[409,"The primary guild needs a tag before you can display its badge."],not_signed_in:[401,"Sign in to use Guilds."],invalid_request:[400,"Invalid Guilds request."],unavailable:[404,"That guild or invitation is unavailable."],ownership_required:[409,"Transfer or explicitly relinquish ownership before leaving the guild."],content_rejected:[400,"That text does not meet Guild community standards. Revise it and try again."],limit_reached:[409,"Guild limit reached."],refresh_required:[409,"Refresh Guilds before trying again."],try_later:[429,"Please wait before trying again."]}[result.error]??[503,"Guilds are unavailable. Try again."];return jsonResponse(e[0],{message:e[1]},corsHeaders);}
  if(op==="own_badge")return jsonResponse(200,{badge:projectGuildBadge(result.badge)},corsHeaders);
  if(op==="tag_availability"){if(typeof result.available!=="boolean")throw Error("Invalid availability");return jsonResponse(200,{available:result.available},corsHeaders);}
  const primary=result.primaryGuildId===null||result.primaryGuildId===undefined?null:result.primaryGuildId;
  if(primary!==null&&!validID(primary))throw Error("Invalid primary");
  if(op==="preview_link")return jsonResponse(200,{invite:guild(result.invite,true)},corsHeaders);
  if(op==="list")return jsonResponse(200,{guilds:boundedArray(result.guilds,20,x=>guild(x)),invites:boundedArray(result.invites,20,x=>guild(x,true)),hasMoreGuilds:result.hasMoreGuilds===true,primaryGuildId:primary,badgeVisible:result.badgeVisible===true},corsHeaders);
  if(op==="detail")return jsonResponse(200,{guild:guild(result.guild),members:boundedArray(result.members,50,x=>member(x)),hasMoreMembers:result.hasMoreMembers===true,pendingInvites:boundedArray(result.pendingInvites,100,x=>member(x,true)),canClaim:result.canClaim===true,primaryGuildId:primary,badgeVisible:result.badgeVisible===true},corsHeaders);
  if(result?.ok!==true||!validID(result.guildId))throw Error("Invalid Guilds acknowledgement");
  return jsonResponse(200,{ok:true,guildId:result.guildId},corsHeaders);
 }catch{return jsonResponse(503,{message:"Guilds are unavailable. Try again."},corsHeaders);}
}
