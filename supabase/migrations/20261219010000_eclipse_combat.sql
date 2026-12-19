-- Phase rewards persist with prestige. Hits are consumed by the ordinary echo queue.
create function private.eclipse_step(s jsonb, op text, expected integer, moves integer[], ms bigint)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
 e jsonb := coalesce(s#>'{prestige,eclipse}','{}');
 n int := coalesce((e->>'phase')::int,0);
 target int; width int; mask int; budget int; rune int; gear int;
 shots int; power numeric; cooldown int; boss boolean; deadline bigint;
 serial bigint; queue jsonb; burst jsonb;
begin
 if jsonb_typeof(s->'prestige') is distinct from 'object' or n not between 0 and 10
    or expected is distinct from n or op is null then raise exception 'Обнови прогресс Затмения'; end if;
 if op='solve' then
   target:=300+50*n;
   if n>=10 or not coalesce(s->'ownedMoons' ? 'clone',false)
      or greatest(0,(s->>'runMaxLevel')::int,(s->>'currentLevel')::int)<target
      then raise exception 'Фаза пока закрыта'; end if;
   width:=(array[5,5,7,7,7,8,8,8,10,10])[n+1];
   mask:=(array[29,8,117,12,8,125,4,129,169,547])[n+1];
   budget:=(array[2,3,3,4,5,4,5,6,6,8])[n+1];
   if moves is null or array_ndims(moves) is distinct from 1 or cardinality(moves)>budget+2
      then raise exception 'Недопустимое число ходов'; end if;
   if cardinality(moves)>budget then
     select count(distinct it->>'type') into gear
       from jsonb_array_elements_text(s->'activeMoons') with ordinality as a(id,pos)
       cross join lateral jsonb_array_elements(s->'equipment'->a.id) slot
       join jsonb_array_elements(s#>'{inventory,items}') it on it->>'id'=slot->>'itemId'
       where a.pos<=coalesce((s->>'maxSlots')::int,1) and s->'ownedMoons' ? a.id
       and (it->>'rarity')::int <= (slot->>'level')::int;
     if cardinality(moves)>budget+least(2,gear/2) then raise exception 'Не хватает ходов';end if;
   end if;
   foreach rune in array moves loop
     if rune is null or rune<0 or rune>=width or mask=0 then raise exception 'Проверь последовательность рун';end if;
     mask:=mask # (1<<rune) # (1<<((rune+width-1)%width)) # (1<<((rune+1)%width));
   end loop;
   if mask<>0 then raise exception 'Остались горящие руны';end if;
   e:=e||jsonb_build_object('phase',n+1,'active',n=0 or coalesce((e->>'active')::boolean,false));
 elsif n=0 then raise exception 'Сначала пройди первую фазу';
 elsif op in ('on','off') then
   if (e->>'active')::boolean=(op='on') then return s;end if;
   e:=e||jsonb_build_object('active',op='on');
 elsif op='cast' then
   if not coalesce((e->>'active')::boolean,false) or ms<coalesce((e->>'readyAt')::bigint,0)
      then raise exception 'Затмение ещё не готово';end if;
   queue:=coalesce(s->'echoQueue','[]');
   if jsonb_array_length(queue)>0 then raise exception 'Дождись завершения Эха';end if;
   boss:=(s->>'currentLevel')::int%10=0;
   deadline:=(s->>'bossDeadline')::bigint;
   serial:=(s->>'moonSerial')::bigint;
   if boss and coalesce(deadline,0)<=ms then raise exception 'Дождись начала боя';end if;
   shots:=3+(n>=3)::int*2+(n>=7)::int*2;
   cooldown:=case when n>=9 then 12 when n>=5 then 16 else 20 end;
   power:=greatest(1,(s->>'finalDamage')::numeric) * (case when n>=2 then 2 else 1.5 end);
   if boss and n>=4 then power:=power*1.5;end if;
   if n>=8 and (s->>'moonHP')::numeric<=(s->>'maxHP')::numeric*0.3 then power:=power*1.5;end if;
   if n>=10 then power:=power*2;end if;
   if boss and n>=6 and serial is not null and (e->>'extended')::bigint is distinct from serial then
     s:=s||jsonb_build_object('bossDeadline',deadline+3000,'bossDuration',coalesce((s->>'bossDuration')::numeric,30)+3);
     e:=e||jsonb_build_object('extended',serial);
   end if;
   burst:=jsonb_build_object('count',shots,'index',0,'damage',least(9007199254740991,round(power)),'isCrit',n>=10);
   s:=s||jsonb_build_object('echoQueue',jsonb_build_array(burst),'echoPending',shots);
   e:=e||jsonb_build_object('readyAt',ms+1000*cooldown);
 else raise exception 'Неизвестное действие Затмения';
 end if;
 return jsonb_set(s,'{prestige,eclipse}',e);
end $$;
revoke all on function private.eclipse_step(jsonb,text,int,int[],bigint) from public,anon,authenticated;

create function private.eclipse_command(op text, expected integer, moves integer[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 uid uuid:=auth.uid(); s jsonb; result jsonb; ms bigint;
begin
 if uid is null or not exists(select 1 from auth.sessions a join auth.users u on u.id=a.user_id
   where a.user_id=uid and a.id=(auth.jwt()->>'session_id')::uuid and (a.not_after is null or a.not_after>now())
     and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
   then raise exception 'Войди в игру заново';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
 select state into strict s from private.game_saves where user_id=uid for update;
 ms:=floor(extract(epoch from clock_timestamp())*1000);
 result:=private.eclipse_step(s,op,expected,moves,ms);
 if result is distinct from s then
   update private.game_saves set state=result,revision=revision+1,updated_at=now() where user_id=uid;
 end if;
 return result#>'{prestige,eclipse}';
end $$;
revoke all on function private.eclipse_command(text,int,int[]) from public,anon,authenticated;
grant execute on function private.eclipse_command(text,int,int[]) to authenticated;

create function public.eclipse_action(op text, expected integer, moves integer[])
returns jsonb language sql security invoker set search_path=''
return private.eclipse_command(op,expected,moves);
revoke all on function public.eclipse_action(text,int,int[]) from public,anon,authenticated;
grant execute on function public.eclipse_action(text,int,int[]) to authenticated;
notify pgrst,'reload schema';
do $test$
declare s jsonb:='{"prestige":{},"currentLevel":750,"runMaxLevel":750,"ownedMoons":["clone","normal"],"activeMoons":["normal"],"equipment":{"normal":[{"level":1,"itemId":1},{"level":1,"itemId":2}]},"inventory":{"items":[{"id":1,"type":"moonstone","rarity":1},{"id":2,"type":"orbit","rarity":1}]},"finalDamage":100,"moonHP":25,"maxHP":100,"bossDeadline":50000,"moonSerial":1}';
 i int; shots jsonb; moves int[]; pattern int; refused boolean;
begin
 for i in 0..9 loop
   pattern:=(array[5,11,21,51,93,147,181,219,683,887])[i+1];
   select array_agg(k order by k) into moves from generate_series(0,9) k where (pattern & (1<<k))<>0;
   s:=private.eclipse_step(s,'solve',i,moves,100);
   shots:=private.eclipse_step(s,'cast',i+1,'{}',100);
   if (shots#>>'{echoQueue,0,count}')::int<>(array[3,3,5,5,5,5,7,7,7,7])[i+1]
     or (shots#>>'{echoQueue,0,damage}')::int<>(array[150,200,200,300,300,300,300,450,450,900])[i+1]
     then raise exception 'phase % invalid',i;end if;
 end loop;
 if shots->>'bossDeadline'<>'53000' then raise exception 'boss duration';end if;
 refused:=false;
 begin perform private.eclipse_step(shots,'cast',10,'{}',101);
 exception when raise_exception then refused:=true;end;
 if not refused then raise exception 'cooldown failed';end if;
 shots:=private.eclipse_step(shots-'echoQueue','cast',10,'{}',12100);
 if shots->>'bossDeadline'<>'53000' then raise exception 'double extension';end if;
 s:=jsonb_set(s,'{prestige}','{}');
 refused:=false;
 begin perform private.eclipse_step(s,'solve',0,array[1,2],100);
 exception when raise_exception then refused:=true;end;
 if not refused then raise exception 'bad solution allowed';end if;
 refused:=false;
 begin perform private.eclipse_step(s,'solve',0,array[1,1,0,2],100);
 exception when raise_exception then refused:=true;end;
 if not refused then raise exception 'too many moves';end if;
end $test$;
