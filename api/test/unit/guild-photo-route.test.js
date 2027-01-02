import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
import {sanitizedWebP,purgeGuildPhotos} from "../../domain/guild-photos.js";
const uid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`,actor=uid(1),g=uid(2),photoId=uid(3),token=uid(4);
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFElEQVR4nGPcIqfBgA0wYRUdtBIAyPABCi7ZGdUAAAAASUVORK5CYII=","base64");
const webp=Buffer.from("UklGRjgAAABXRUJQVlA4ICwAAACQAQCdASoIAAgAAUAmJaACdLoAA5gA/vNpl9ahGHM5v/tof/rQ//Wh/2QAAA==","base64");
const metadata=Buffer.from("EXIF\x04\x00\x00\x00GPS!","binary");
const withMetadata=Buffer.concat([webp,metadata]);withMetadata.writeUInt32LE(withMetadata.length-8,4);
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const url="https://renfo.app/api/guild-photo";
const req=(method,pathname,bytes=null,auth=true,type="image/png")=>new Request(url+pathname,{method,headers:{...(auth?{Authorization:"Bearer fixture"}:{}),"Content-Type":type},...(bytes?{body:bytes}:{})});
function fakeStorage(){
 const objects=new Map();
 const bucket={get:vi.fn(async key=>{const value=objects.get(key);return value?{...value,body:new Response(value.bytes).body}:null}),
  head:vi.fn(async key=>objects.get(key)??null),
  put:vi.fn(async(key,bytes,options)=>{const value={bytes,size:bytes.length,customMetadata:options.customMetadata};objects.set(key,value);return value}),
  delete:vi.fn(async(key)=>{objects.delete(key)})};
 return {objects,bucket};
}
afterEach(()=>vi.unstubAllGlobals());
test("private photo upload strips metadata, rejects invalid input, reuses exact upload and authorizes every read",async()=>{
 const {bucket,objects}=fakeStorage();let ready=false,allowed=false;
 const transform=vi.fn(()=>({output:async()=>({response:()=>new Response(withMetadata)})}));
 const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server",IMAGES:{input:vi.fn(()=>({transform}))},SUBMISSION_ASSETS_PRIVATE:bucket};
 const fetch=vi.fn(async(url,options)=>{
  if(String(url).includes("/auth/v1/user"))return json({id:actor});
  const {actor:a,op,args}=JSON.parse(options.body);expect(a).toBe(actor);
  if(op==="reserve"){expect(args.guildId).toBe(g);expect(args.photoId).toBe(photoId);return json({storageToken:token,ready})}
  if(op==="finalize"){expect(args.storageToken).toBe(token);expect(args.byteSize).toBe(webp.length);ready=true;return json({ok:true,id:photoId})}
  if(op==="read"||op==="read_report")return allowed?json({storageToken:token,byteSize:webp.length}):json({error:"unavailable"});
  return json({error:"invalid_request"});
 });
 vi.stubGlobal("fetch",fetch);
 const query=`?guildId=${g}&photoId=${photoId}`;
 expect((await worker.fetch(req("POST",query,png,false),env)).status).toBe(401);
 expect((await worker.fetch(req("POST",query,Buffer.from("not a png")),env)).status).toBe(400);
 expect(bucket.put).not.toHaveBeenCalled();
 const saved=await worker.fetch(req("POST",query,png),env);expect(saved.status).toBe(200);expect(await saved.json()).toEqual({ok:true,id:photoId});
 expect(bucket.put).toHaveBeenCalledTimes(1);expect(bucket.put.mock.calls[0][0]).toBe(`guild-feed/photos/v1/${token}.webp`);
 expect(Buffer.from([...objects.values()][0].bytes)).toEqual(webp);
 expect(sanitizedWebP(withMetadata)).toEqual(new Uint8Array(webp));
 expect((await worker.fetch(req("POST",query,png),env)).status).toBe(200);expect(transform).toHaveBeenCalledTimes(1);
 expect((await worker.fetch(req("GET","/"+photoId,null,false),env)).status).toBe(401);
 expect((await worker.fetch(req("GET","/"+photoId),env)).status).toBe(404);expect(bucket.get).not.toHaveBeenCalled();
 allowed=true;
 const response=await worker.fetch(req("GET","/"+photoId),env);
 expect(response.headers.get("Cache-Control")).toBe("private, no-store");expect(response.headers.get("Content-Type")).toBe("image/webp");expect(Buffer.from(await response.arrayBuffer())).toEqual(webp);
 expect((await worker.fetch(req("GET","/report/"+uid(9)),env)).status).toBe(200);
 allowed=false;const readsBeforeRevocation=bucket.get.mock.calls.length;
 const revoked=await worker.fetch(req("GET","/"+photoId),env);
 expect(revoked.status).toBe(404);expect(revoked.headers.get("Cache-Control")).toContain("no-store");
 expect(bucket.get).toHaveBeenCalledTimes(readsBeforeRevocation);
});
test("cleanup only acknowledges deleted, validated opaque keys and retries failures",async()=>{
 const {bucket}=fakeStorage();
 const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server",SUBMISSION_ASSETS_PRIVATE:bucket};
 const fetch=vi.fn(async(url,options)=>JSON.parse(options.body).op==="list"?json({tokens:[token]}):json({ok:true}));
 vi.stubGlobal("fetch",fetch);bucket.delete.mockRejectedValueOnce(Error("interrupted"));
 await expect(purgeGuildPhotos(env)).rejects.toThrow();expect(fetch).toHaveBeenCalledTimes(1);
 await purgeGuildPhotos(env);expect(bucket.delete).toHaveBeenCalledWith(`guild-feed/photos/v1/${token}.webp`);
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({op:"ack",args:{storageToken:token}});
});
