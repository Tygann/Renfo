import {requireAuthenticatedUser} from "../domain/auth.js";
import {meetupRpc} from "../domain/meetups.js";
import {jsonResponse} from "../lib/http.js";
import {readBounded} from "./friends.js";
import {projectGuildBadge} from "../domain/guild-identity.js";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=v=>typeof v==="string"&&uuid.test(v);
const text=(v,max,min=0)=>typeof v==="string"&&v.length<=max&&v.trim().length>=min&&![...v].some(c=>c.charCodeAt(0)<32||c.charCodeAt(0)===127);
const reasons=new Set(["harassment","objectionable","spam","other"]);
const reads=new Set(["search","detail","visibility","my_requests","hidden","pending"]);
const pages=new Set(["search","my_requests","hidden","pending"]);
const all=new Set([...reads,"set_discoverable","request","withdraw","approve","decline","hide","unhide","report"]);
const errors={not_signed_in:[401,"Sign in to use Guilds."],invalid_request:[400,"Invalid Guild directory request."],unavailable:[404,"That guild or request is unavailable."],refresh_required:[409,"Refresh Guilds before trying again."],try_later:[429,"Please wait before trying again."],limit_reached:[409,"Guild request limit reached."],tag_required:[409,"Set a guild tag before enabling discovery."]};
function card(v,detail=false){const badge=projectGuildBadge(v);if(!id(v?.id)||!text(v.name,80,1)||!badge||!Number.isSafeInteger(v.memberCount)||v.memberCount<0||(detail&&!text(v.description,500)))throw Error("Invalid directory result");return {id:v.id,name:v.name,...badge,memberCount:v.memberCount,...(detail?{description:v.description}:{})};}
function date(v){return typeof v==="string"&&Number.isFinite(Date.parse(v));}
function page(v,map){if(!Array.isArray(v?.items)||v.items.length>20||typeof v.hasMore!=="boolean")throw Error("Invalid directory page");return {items:v.items.map(map),hasMore:v.hasMore};}
function queue(v){if(!id(v?.joinRequestId)||!id(v.applicantId)||!text(v.username,100,1)||v.username.includes("@")||!date(v.createdAt))throw Error("Invalid join request");return {joinRequestId:v.joinRequestId,applicantId:v.applicantId,username:v.username,createdAt:v.createdAt};}
function own(v){if(!id(v?.joinRequestId)||!date(v.createdAt))throw Error("Invalid join request");return {joinRequestId:v.joinRequestId,createdAt:v.createdAt,guild:card(v.guild)};}
export async function handleGuildDirectoryRequest(request,env,corsHeaders){
 const reply=(status,body)=>jsonResponse(status,body,corsHeaders);const invalid=()=>reply(400,{message:"Invalid Guild directory request."});
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return reply(405,{message:"Method not allowed."});
 try{const auth=await requireAuthenticatedUser(request,env,corsHeaders);if(auth.errorResponse)return auth.errorResponse;if(!id(auth.user.id)||auth.user.is_anonymous===true)return reply(401,{message:"Sign in to use Guilds."});
  let body;try{body=await readBounded(request,2048);}catch{return invalid();}const op=body?.op,args={};if(!all.has(op))return invalid();
  if(!["search","my_requests","hidden"].includes(op)){if(!id(body.guildId))return invalid();args.guildId=body.guildId.toLowerCase();}
  if(!reads.has(op)){if(!id(body.requestId))return invalid();args.requestId=body.requestId.toLowerCase();}
  if(pages.has(op)&&body.after!==undefined){if(!id(body.after))return invalid();args.after=body.after.toLowerCase();}
  if(op==="search"){if(!text(body.query??"",80))return invalid();args.query=(body.query??"").trim();}
  if(op==="set_discoverable"){if(typeof body.discoverable!=="boolean")return invalid();args.discoverable=body.discoverable;}
  if(["approve","decline","withdraw"].includes(op)){if(!id(body.joinRequestId))return invalid();args.joinRequestId=body.joinRequestId.toLowerCase();}
  if(op==="report"){if(!reasons.has(body.reason))return invalid();args.reason=body.reason;}
  const result=await meetupRpc(env,"renfo_guild_directory_command",{actor:auth.user.id,op,args});
  if(result?.error){const [status,message]=errors[result.error]??[503,"Guild directory is unavailable. Try again."];return reply(status,{message});}
  if(op==="search"||op==="hidden")return reply(200,page(result,v=>card(v)));
  if(op==="my_requests")return reply(200,page(result,own));
  if(op==="pending")return reply(200,page(result,queue));
  if(op==="detail"){if(result.joinRequestId!==null&&!id(result.joinRequestId))throw Error("Invalid pending request");return reply(200,{guild:card(result.guild,true),joinRequestId:result.joinRequestId});}
  if(op==="visibility"){if(typeof result.discoverable!=="boolean")throw Error("Invalid discovery setting");return reply(200,{discoverable:result.discoverable});}
  if(result?.ok!==true||result.guildId!==args.guildId)throw Error("Invalid acknowledgement");return reply(200,{ok:true,guildId:result.guildId});
 }catch{return reply(503,{message:"Guild directory is unavailable. Try again."});}
}
