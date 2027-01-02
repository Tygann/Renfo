import {meetupRpc} from "./meetups.js";

export const MAX_GUILD_PHOTO_INPUT=5*1024*1024;
export const MAX_GUILD_PHOTO_OUTPUT=2*1024*1024;
const MAX_SIDE=1600;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export const guildPhotoID=x=>typeof x==="string"&&uuid.test(x);
function key(token){if(!guildPhotoID(token))throw Error("Invalid photo token");return `guild-feed/photos/v1/${token.toLowerCase()}.webp`;}
function fail(message,status=400){return Object.assign(new Error(message),{status});}
function mapped(result){
 if(result?.error){
  const errors={not_signed_in:[401,"Sign in to continue."],invalid_request:[400,"Invalid photo request."],unavailable:[404,"Photo unavailable."],refresh_required:[409,"Refresh before trying again."],try_later:[429,"Please wait before uploading another photo."],storage_limit:[409,"Guild photo storage or monthly upload limit reached. Try again later."]};
  const [status,message]=errors[result.error]??[503,"Photo unavailable. Try again."];
  throw fail(message,status);
 }
 return result;
}
async function rpc(env,actor,op,args){return mapped(await meetupRpc(env,"renfo_guild_photo_command",{actor,op,args}));}
export async function boundedPhotoBytes(stream,limit){
 if(!stream)throw fail("Choose a photo first.");
 const reader=stream.getReader(),parts=[];let count=0;
 try{
  while(true){const {value,done}=await reader.read();if(done)break;count+=value.byteLength;
   if(count>limit){await reader.cancel();throw fail("Photo is too large.");}parts.push(value);}
 }finally{reader.releaseLock();}
 if(!count)throw fail("Choose a photo first.");
 const out=new Uint8Array(count);let offset=0;
 for(const part of parts){out.set(part,offset);offset+=part.byteLength;}
 return out;
}
function ascii(bytes,start,count){return String.fromCharCode(...bytes.subarray(start,start+count));}
function inputMatches(bytes,type){
 if(type==="image/jpeg")return bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255;
 if(type==="image/png")return bytes.length>=8&&[137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n);
 return type==="image/webp"&&bytes.length>=12&&ascii(bytes,0,4)==="RIFF"&&ascii(bytes,8,4)==="WEBP";
}
const safeDimensions=(w,h)=>Number.isInteger(w)&&Number.isInteger(h)&&w>0&&h>0&&w<=MAX_SIDE&&h<=MAX_SIDE;
// The Images binding re-decodes and re-encodes the supplied photograph. We
// additionally rebuild the resulting WebP container from pixel-data chunks,
// excluding EXIF, XMP and color/profile metadata before storing any bytes.
export function sanitizedWebP(bytes){
 if(bytes.length<20||ascii(bytes,0,4)!=="RIFF"||ascii(bytes,8,4)!=="WEBP")throw fail("Photo could not be processed.");
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(view.getUint32(4,true)+8!==bytes.length)throw fail("Photo could not be processed.");
 const chunks=[];let pos=12,images=0,extended=false,alpha=false;
 while(pos<bytes.length){
  if(pos+8>bytes.length)throw fail("Photo could not be processed.");
  const type=ascii(bytes,pos,4),length=view.getUint32(pos+4,true),start=pos+8,end=start+length,padded=end+(length%2);
  if(end>bytes.length||padded>bytes.length)throw fail("Photo could not be processed.");
  if(type==="VP8X"){
   if(extended||length!==10||images||alpha||(bytes[start]&2)!==0)throw fail("Animated photos are not supported.");
   extended=true;
   const w=1+bytes[start+4]+bytes[start+5]*256+bytes[start+6]*65536;
   const h=1+bytes[start+7]+bytes[start+8]*256+bytes[start+9]*65536;
   if(!safeDimensions(w,h))throw fail("Photo dimensions are unsupported.");
   const chunk=bytes.slice(pos,padded);chunk[8]&=16;chunk[9]=0;chunk[10]=0;chunk[11]=0;chunks.push(chunk);
  }else if(type==="VP8 "){
   if(images++||length<10||bytes[start+3]!==157||bytes[start+4]!==1||bytes[start+5]!==42||
      !safeDimensions(view.getUint16(start+6,true)&16383,view.getUint16(start+8,true)&16383))throw fail("Photo dimensions are unsupported.");
   chunks.push(bytes.slice(pos,padded));
  }else if(type==="VP8L"){
   if(images++||alpha||length<5||bytes[start]!==47)throw fail("Photo could not be processed.");
   const w=1+bytes[start+1]+((bytes[start+2]&63)<<8),h=1+(bytes[start+2]>>6)+(bytes[start+3]<<2)+((bytes[start+4]&15)<<10);
   if(!safeDimensions(w,h))throw fail("Photo dimensions are unsupported.");
   chunks.push(bytes.slice(pos,padded));
  }else if(type==="ALPH"){
   if(!extended||alpha||images||length===0)throw fail("Photo could not be processed.");
   alpha=true;chunks.push(bytes.slice(pos,padded));
  }else if(!["EXIF","XMP ","ICCP"].includes(type))throw fail("Photo could not be processed.");
  pos=padded;
 }
 if(images!==1)throw fail("Photo could not be processed.");
 const size=12+chunks.reduce((sum,c)=>sum+c.length,0);
 if(size>MAX_GUILD_PHOTO_OUTPUT)throw fail("Photo is too large after processing. Choose a smaller image.");
 const out=new Uint8Array(size);out.set(bytes.subarray(0,12));new DataView(out.buffer).setUint32(4,size-8,true);
 let offset=12;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.length;}
 return out;
}
function bucket(env){
 const result=env.SUBMISSION_ASSETS_PRIVATE;
 if(!result||typeof result.get!=="function"||typeof result.put!=="function"||typeof result.head!=="function"||typeof result.delete!=="function")
  throw fail("Photo storage unavailable. Try again.",503);
 return result;
}
function sizeValid(n){return Number.isSafeInteger(n)&&n>0&&n<=MAX_GUILD_PHOTO_OUTPUT;}
export async function uploadGuildPhoto(request,env,actor,guildId,photoId){
 const storage=bucket(env),type=request.headers.get("Content-Type")?.split(";")[0].toLowerCase();
 if(!env.IMAGES)throw fail("Photo processing unavailable. Try again.",503);
 if(!["image/jpeg","image/png","image/webp"].includes(type))throw fail("Choose a JPEG, PNG, or WebP photo.");
 const declared=Number(request.headers.get("Content-Length")??0);
 if(declared>MAX_GUILD_PHOTO_INPUT)throw fail("Choose a photo up to 5 MB.");
 const raw=await boundedPhotoBytes(request.body,MAX_GUILD_PHOTO_INPUT);
 if(!inputMatches(raw,type))throw fail("Unsupported image file.");
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",raw)),x=>x.toString(16).padStart(2,"0")).join("");
 const reserved=await rpc(env,actor,"reserve",{guildId,photoId,inputDigest:digest});
 if(typeof reserved?.ready!=="boolean"||!guildPhotoID(reserved.storageToken))throw Error("Invalid reservation");
 if(reserved.ready)return {ok:true,id:photoId};
 const objectKey=key(reserved.storageToken);
 let existing=await storage.head(objectKey);
 if(!existing){
  let image;
  try{image=(await env.IMAGES.input(new Response(raw).body).transform({width:MAX_SIDE,height:MAX_SIDE,fit:"scale-down"})
    .output({format:"image/webp",quality:82,anim:false})).response();}
  catch{throw fail("That photo could not be read. Choose another image.");}
  if(!image.ok)throw fail("Photo processing unavailable. Try again.",503);
  const output=sanitizedWebP(await boundedPhotoBytes(image.body,MAX_GUILD_PHOTO_OUTPUT+512*1024));
  existing=await storage.put(objectKey,output,{onlyIf:{etagDoesNotMatch:"*"},customMetadata:{inputDigest:digest},
    httpMetadata:{contentType:"image/webp",cacheControl:"private, no-store"},storageClass:"Standard"});
  if(!existing)existing=await storage.head(objectKey);
 }
 if(!existing||existing.customMetadata?.inputDigest!==digest||!sizeValid(existing.size))throw fail("Photo upload could not be confirmed.",503);
 const confirmed=await rpc(env,actor,"finalize",{guildId,photoId,storageToken:reserved.storageToken,byteSize:existing.size});
 if(confirmed?.ok!==true||confirmed.id!==photoId)throw Error("Invalid photo acknowledgement");
 return {ok:true,id:photoId};
}
export async function readGuildPhoto(env,actor,id,report=false){
 const storage=bucket(env);
 const allowed=await rpc(env,actor,report?"read_report":"read",report?{reportId:id}:{photoId:id});
 if(!guildPhotoID(allowed?.storageToken)||!sizeValid(allowed.byteSize))throw Error("Invalid photo acknowledgement");
 const object=await storage.get(key(allowed.storageToken));
 if(!object?.body||object.size!==allowed.byteSize)throw fail("Photo unavailable.",404);
 return {body:object.body,size:allowed.byteSize};
}
export async function cancelGuildPhoto(env,actor,guildId,photoId){
 const result=await rpc(env,actor,"cancel",{guildId,photoId});
 if(result?.ok!==true||result.id!==photoId)throw Error("Invalid acknowledgement");
 return {ok:true,id:photoId};
}
export async function purgeGuildPhotos(env){
 const storage=bucket(env);
 const due=await meetupRpc(env,"renfo_guild_photo_cleanup",{op:"list",args:{}});
 if(!Array.isArray(due?.tokens)||due.tokens.length>100||due.tokens.some(x=>!guildPhotoID(x)))throw Error("Photo cleanup unavailable");
 for(const token of due.tokens){
  await storage.delete(key(token));
  const result=await meetupRpc(env,"renfo_guild_photo_cleanup",{op:"ack",args:{storageToken:token}});
  if(result?.ok!==true)throw Error("Photo cleanup acknowledgement unavailable");
 }
}
