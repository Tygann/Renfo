import {afterEach,expect,test,vi} from "vitest";
import worker from "../../worker.js";
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`,actor=id(1),g=id(2),post=id(3),reqId=id(4);
const env={SUPABASE_URL:"https://example.invalid",SUPABASE_API_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-server"};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
const req=(path,body,token="fixture")=>new Request("https://renfo.app/api/guild-"+path,{method:"POST",headers:{...(token?{Authorization:`Bearer ${token}`}:{}),"Content-Type":"application/json"},body:JSON.stringify(body)});
afterEach(()=>vi.unstubAllGlobals());
test("guild content uses authenticated actor, bounded request and no-store acknowledgement",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor,is_anonymous:true})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,id:post,secret:"ignore"})).mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"unavailable"}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req("feed",{op:"list",guildId:g},""),env)).status).toBe(401);
 expect((await worker.fetch(req("feed",{op:"list",guildId:g}),env)).status).toBe(401);
 expect((await worker.fetch(req("feed",{op:"create",guildId:g,itemId:post,requestId:reqId,body:"x".repeat(4001)}),env)).status).toBe(400);
 const response=await worker.fetch(req("feed",{op:"create",guildId:g,itemId:post,requestId:reqId,body:"hi",actor:g}),env);
 expect(response.status).toBe(200);expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(await response.json()).toEqual({ok:true,id:post});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"create",args:{guildId:g,itemId:post,requestId:reqId,body:"hi"}});
 expect((await worker.fetch(req("events",{op:"detail",guildId:g,itemId:post}),env)).status).toBe(404);
});
test("guild event detail exposes only linked-faire, schedule and own RSVP/counts, never a private roster",async()=>{
 const event={id:post,title:"Fixture Campfire",festivalId:42,festivalName:"Fixture Faire",startsAt:"2027-04-02T04:00:00Z",endsAt:"2027-04-02T07:00:00Z",timezone:"America/Chicago",meetingSpot:"Camp pavilion",cancelled:false,revision:1,canManage:false,canReport:true,response:"going",counts:{going:1,maybe:0,notGoing:0}};
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({event:{...event,roster:[id(99)],private:"ignore"}}));
 vi.stubGlobal("fetch",fetch);
 const response=await worker.fetch(req("events",{op:"detail",guildId:g,itemId:post}),env);
 expect(response.status).toBe(200);expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(await response.json()).toEqual({event});
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"detail",args:{guildId:g,itemId:post}});
});
test("guild content rejection is an actionable private error",async()=>{
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({error:"content_rejected",private:"ignore"}));
 vi.stubGlobal("fetch",fetch);
 const response=await worker.fetch(req("feed",{op:"create",guildId:g,itemId:post,requestId:reqId,body:"Fixture content"}),env);
 expect(response.status).toBe(400);expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(await response.json()).toEqual({message:"That text does not meet Guild community standards. Revise it and try again."});
});

test("guild event coordination validates and projects only optional meeting point and explicitly shared response fields",async()=>{
 const event={id:post,title:"Fixture Campfire",festivalId:42,festivalName:"Fixture Faire",startsAt:"2027-04-02T04:00:00Z",endsAt:"2027-04-02T07:00:00Z",timezone:"America/Chicago",meetingSpot:"Camp pavilion",cancelled:false,revision:1,canManage:false,canReport:true,response:"going",counts:{going:1,maybe:0,notGoing:0},meetingPoint:{latitude:30,longitude:-97,private:"ignore"},attendees:[{id:actor,username:"Fixture Member",response:"going",email:"private@example.invalid"}],shareResponse:true,moreAttendees:false};
 const fetch=vi.fn().mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({event}))
  .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,id:post}))
  .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,id:post}))
  .mockResolvedValueOnce(json({id:actor}));
 vi.stubGlobal("fetch",fetch);
 const response=await worker.fetch(req("events",{op:"detail",guildId:g,itemId:post,afterAttendeeId:actor}),env);
 expect(response.status).toBe(200);
 expect((await response.json()).event).toEqual({...event,meetingPoint:{latitude:30,longitude:-97},attendees:[{id:actor,username:"Fixture Member",response:"going"}]});
 expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({actor,op:"detail",args:{guildId:g,itemId:post,afterAttendeeId:actor}});
 expect((await worker.fetch(req("events",{op:"rsvp",guildId:g,itemId:post,requestId:reqId,response:"going",shareResponse:true}),env)).status).toBe(200);
 expect(JSON.parse(fetch.mock.calls[3][1].body).args.shareResponse).toBe(true);
 const edit={op:"edit",guildId:g,itemId:post,requestId:reqId,revision:1,title:event.title,festivalId:42,startsAt:event.startsAt,endsAt:event.endsAt,timezone:event.timezone,meetingSpot:event.meetingSpot};
 expect((await worker.fetch(req("events",{...edit,meetingPoint:{latitude:30,longitude:-97,liveLocation:"ignore"}}),env)).status).toBe(200);
 expect(JSON.parse(fetch.mock.calls[5][1].body).args.meetingPoint).toEqual({latitude:30,longitude:-97});
 expect((await worker.fetch(req("events",{...edit,meetingPoint:{latitude:91,longitude:0}}),env)).status).toBe(400);
});

test("reaction requests allow only fixed choices and expose aggregate summaries, not reactor identities",async()=>{
 const fixture={id:post,authorId:id(5),username:"Member",body:"Hello",createdAt:"2027-01-01T00:00:00Z",revision:1,canEdit:false,canDelete:false,kind:"post",pinned:false,canPin:false};
 const fetch=vi.fn()
 .mockResolvedValueOnce(json({id:actor}))
 .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({ok:true,id:post}))
 .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({items:[{...fixture,reactions:{like:1,love:0,cheer:0,mine:"like",reactorIds:[id(7)]}}]}))
 .mockResolvedValueOnce(json({id:actor})).mockResolvedValueOnce(json({items:[{...fixture,reactions:{like:-1,love:0,cheer:0,mine:null}}]}));
 vi.stubGlobal("fetch",fetch);
 expect((await worker.fetch(req("feed",{op:"react",guildId:g,itemId:post,requestId:reqId,reaction:"custom"}),env)).status).toBe(400);
 expect(fetch).toHaveBeenCalledTimes(1);
 expect((await worker.fetch(req("feed",{op:"react",guildId:g,itemId:post,requestId:reqId,reaction:"like",actor:g}),env)).status).toBe(200);
 expect(fetch.mock.calls.at(-1)[0].toString()).toContain("/rpc/renfo_guild_feed_reactions");
 expect(JSON.parse(fetch.mock.calls.at(-1)[1].body)).toEqual({actor,op:"react",args:{guildId:g,itemId:post,requestId:reqId,reaction:"like"}});
 const response=await worker.fetch(req("feed",{op:"list",guildId:g}),env);
 expect(response.headers.get("Cache-Control")).toBe("no-store");
 expect(await response.json()).toEqual({items:[{...fixture,reactions:{like:1,love:0,cheer:0,mine:"like"}}]});
 expect((await worker.fetch(req("feed",{op:"list",guildId:g}),env)).status).toBe(503);
});
