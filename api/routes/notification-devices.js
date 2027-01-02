import {requireAuthenticatedUser} from "../domain/auth.js";
import {meetupRpc} from "../domain/meetups.js";
import {jsonResponse} from "../lib/http.js";
import {readBounded} from "./friends.js";
import {apnsAvailable} from "../domain/apns-notifications.js";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const id=value=>typeof value==="string"&&uuid.test(value);
const proof=value=>typeof value==="string"&&/^[0-9a-f]{64}$/.test(value)&&!/^0+$/.test(value);
const env=value=>value==="development"||value==="production";
const token=value=>typeof value==="string"&&/^[0-9a-f]{32,512}$/.test(value)&&value.length%2===0;
const date=value=>typeof value==="string"&&value.length<=40&&Number.isFinite(Date.parse(value));
const errors={invalid_request:[400,"Invalid notification registration."],not_signed_in:[401,"Sign in to continue."],
 refresh_required:[409,"The device registration changed. Retry."],limit_reached:[409,"Too many registered devices."],try_later:[429,"Please wait before registering again."]};

export async function handleNotificationDeviceRequest(request,bindings,corsHeaders){
 if(request.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders});
 if(request.method!=="POST")return jsonResponse(405,{message:"Method not allowed."},corsHeaders);
 try{
  let body;
  try{body=await readBounded(request,2048);}catch{return jsonResponse(400,{message:"Invalid notification registration."},corsHeaders);}
  const op=body?.op;
  if(!["available","reserve","register","revoke"].includes(op))return jsonResponse(400,{message:"Invalid notification registration."},corsHeaders);
  let actor=null;
  if(op!=="revoke"){
   const auth=await requireAuthenticatedUser(request,bindings,corsHeaders);
   if(auth.errorResponse)return auth.errorResponse;
   if(!id(auth.user.id)||auth.user.is_anonymous===true)return jsonResponse(401,{message:"Sign in to continue."},corsHeaders);
   actor=auth.user.id;
   if(!env(body.environment))return jsonResponse(400,{message:"Invalid notification registration."},corsHeaders);
   const available=apnsAvailable(bindings,body.environment);
   if(op==="available")return jsonResponse(200,{available},corsHeaders);
   if(!available)return jsonResponse(503,{message:"Device notifications are not available yet."},corsHeaders);
  }
  if(!id(body.installationId)||!proof(body.proof)||!Number.isSafeInteger(body.generation)||body.generation<1||body.generation>2147483647)
    return jsonResponse(400,{message:"Invalid notification registration."},corsHeaders);
  const args={installationId:body.installationId,proof:body.proof,generation:body.generation};
  if(op==="register"){
   if(!token(body.deviceToken)||!["directMessages","guildMessages","announcements"].every(key=>typeof body[key]==="boolean")
     ||!(body.directMessages||body.guildMessages||body.announcements))return jsonResponse(400,{message:"Select notification categories before enabling."},corsHeaders);
   Object.assign(args,{environment:body.environment,deviceToken:body.deviceToken,directMessages:body.directMessages,guildMessages:body.guildMessages,announcements:body.announcements});
  }
  const result=await meetupRpc(bindings,"renfo_notification_device_command",{actor,op,args});
  if(result?.error){const [status,message]=errors[result.error]??[503,"Unable to confirm notification settings."];return jsonResponse(status,{message},corsHeaders);}
  if(result?.ok!==true)throw Error("Invalid notification acknowledgement");
  if(op==="register"){
   if(!date(result.leaseUntil))throw Error("Invalid notification lease");
   return jsonResponse(200,{ok:true,leaseUntil:result.leaseUntil},corsHeaders);
  }
  // Reservations and capability-based revocations do not return a device
  // token, owner, preference or lease. Revocation is not a status

  // oracle.
  return jsonResponse(200,{ok:true},corsHeaders);
 }catch{return jsonResponse(503,{message:"Unable to confirm notification settings. Try again."},corsHeaders);}
}
