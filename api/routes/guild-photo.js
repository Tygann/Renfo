import {requireAuthenticatedUser} from "../domain/auth.js";
import {guildPhotoID,uploadGuildPhoto,readGuildPhoto,cancelGuildPhoto} from "../domain/guild-photos.js";
import {jsonResponse} from "../lib/http.js";
export async function handleGuildPhotoRequest(request,env,corsHeaders,url){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 try{
  const auth=await requireAuthenticatedUser(request,env,corsHeaders);
  if(auth.errorResponse)return auth.errorResponse;
  if(!guildPhotoID(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to continue."},corsHeaders);
  const match=url.pathname.match(/^\/api\/guild-photo\/(report\/)?([a-f0-9-]{36})$/i);
  if(request.method==="GET"&&match&&guildPhotoID(match[2])){
    const result=await readGuildPhoto(env,auth.user.id,match[2].toLowerCase(),!!match[1]);
    return new Response(result.body,{status:200,headers:{...corsHeaders,"Content-Type":"image/webp","Content-Length":String(result.size),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }
  const guildId=url.searchParams.get("guildId"),photoId=url.searchParams.get("photoId");
  if(url.pathname!=="/api/guild-photo"||!["POST","DELETE"].includes(request.method))return jsonResponse(405,{message:"Method not allowed."},corsHeaders);
  if(!guildPhotoID(guildId)||!guildPhotoID(photoId))return jsonResponse(400,{message:"Invalid photo request."},corsHeaders);
  const result=await (request.method==="POST"?uploadGuildPhoto(request,env,auth.user.id,guildId.toLowerCase(),photoId.toLowerCase()):cancelGuildPhoto(env,auth.user.id,guildId.toLowerCase(),photoId.toLowerCase()));
  return jsonResponse(200,result,corsHeaders);
 }catch(err){
  const status=[400,401,404,409,429,503].includes(err?.status)?err.status:503;
  const message=status===503?"Photo unavailable. Try again.":err.message;
  return jsonResponse(status,{message},corsHeaders);
 }
}
