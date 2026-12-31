-- Applied only after real, current social migrations.
insert into renfo_guilds_private.guilds(id,owner_id,name,tag,crest,discoverable,tag_changed_at) values
 (public.fixture_id(601),public.fixture_id(1),'Surviving Guild','SAFE','oak',true,now()),
 (public.fixture_id(602),public.fixture_id(1),'Empty Guild','EMPTY','oak',true,now()),
 (public.fixture_id(603),public.fixture_id(2),'Other Guild','OTHER','oak',true,now());
insert into renfo_guilds_private.members(guild_id,user_id,admin,title) values
 (public.fixture_id(601),public.fixture_id(1),false,'Captain'),
 (public.fixture_id(601),public.fixture_id(2),true,'Steward'),
 (public.fixture_id(602),public.fixture_id(1),false,null),
 (public.fixture_id(603),public.fixture_id(2),false,null);
insert into renfo_guilds_private.posts(id,guild_id,author_id,body,kind) values
 (public.fixture_id(701),public.fixture_id(601),public.fixture_id(1),'Deleted actor post','post'),
 (public.fixture_id(702),public.fixture_id(601),public.fixture_id(2),'Surviving post','post'),
 (public.fixture_id(703),public.fixture_id(601),public.fixture_id(2),'Surviving event','event');
insert into renfo_guilds_private.comments(id,post_id,author_id,body) values
 (public.fixture_id(711),public.fixture_id(702),public.fixture_id(1),'Deleted comment'),
 (public.fixture_id(712),public.fixture_id(702),public.fixture_id(2),'Surviving comment');
insert into renfo_guilds_private.events(id,starts_at,ends_at,timezone,meeting_spot)
 values(public.fixture_id(703),now()+interval '1 day',now()+interval '2 days','UTC','Fixture place');
insert into renfo_guilds_private.rsvps values(public.fixture_id(703),public.fixture_id(1),'going'),(public.fixture_id(703),public.fixture_id(2),'going');
insert into renfo_guilds_private.reports(id,reporter_id,guild_id,kind,target_id,reason,reported_text) values
 (public.fixture_id(721),public.fixture_id(2),public.fixture_id(601),'member',public.fixture_id(1),'spam','Deleted profile snapshot'),
 (public.fixture_id(722),public.fixture_id(3),public.fixture_id(601),'post',public.fixture_id(702),'spam','Surviving post snapshot');
insert into renfo_friends_private.edges(low_id,high_id,requester,accepted) values
 (public.fixture_id(1),public.fixture_id(2),public.fixture_id(1),true),
 (public.fixture_id(2),public.fixture_id(3),public.fixture_id(2),true);
