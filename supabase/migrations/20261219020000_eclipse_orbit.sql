-- The target loses a fraction of its remaining health atomically, never a lethal hit.
create or replace function private.eclipse_step(s jsonb, op text, expected integer, moves integer[], ms bigint)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
 e jsonb := coalesce(s#>'{prestige,eclipse}','{}');
 n int := coalesce((e->>'phase')::int,0);
 target int; width int; mask int; budget int; rune int; gear int;
 fraction int; hp bigint; attacks numeric; power numeric; cooldown int; boss boolean; deadline bigint;
 serial bigint;
begin
 if jsonb_typeof(s->'prestige') is distinct from 'object' or n not between 0 and 10
    or expected is distinct from n or op is null then raise exception 'Обнови прогресс Затмения'; end if;
 if op='solve' then
   target:=300+50*n;
   if n>=10 or not coalesce(s->'ownedMoons' ? 'clone',false)
      or greatest(0,(s->>'runMaxLevel')::bigint,(s->>'currentLevel')::bigint)<target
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
   n:=n+1;
   e:=(e-'active')||jsonb_build_object('phase',n);
 elsif op='restore' and n>0 then
   if not coalesce(s->'ownedMoons' ? 'clone',false)
      or greatest(0,(s->>'runMaxLevel')::bigint,(s->>'currentLevel')::bigint)<300 then
     raise exception 'Нужны Клон и 300 уровень в этом забеге';end if;
   e:=e-'active';
 elsif op='pulse' and n>0 then
   if not coalesce(s->'ownedMoons' ? 'eclipse',false) or not exists(
     select 1 from jsonb_array_elements_text(s->'activeMoons') with ordinality as a(id,pos)
     where a.id='eclipse' and a.pos<=(s->>'maxSlots')::int
   ) then raise exception 'Затмение неактивно';end if;
   attacks:=coalesce((s->>'clickCount')::numeric,0)+coalesce((s->>'ufoShots')::numeric,0);
   if ms<coalesce((e->>'readyAt')::bigint,0) or attacks<=coalesce((e->>'attacks')::numeric,0) then return s;end if;
   boss:=(s->>'currentLevel')::bigint%10=0;
   deadline:=(s->>'bossDeadline')::bigint;
   serial:=(s->>'moonSerial')::bigint;
   if boss and coalesce(deadline,0)<=ms then return s;end if;
   cooldown:=case when n>=9 then 4 when n>=5 then 5 else 6 end;
   fraction:=(array[12,16,20,20,20,20,24,28,28,34])[n];
   if boss and n>=4 then fraction:=fraction+6;end if;
   hp:=(s->>'moonHP')::bigint;
   if hp is null or hp<=1 then return s;end if;
   power:=floor(hp::numeric*fraction/100);
   if boss and n>=6 and serial is not null and (e->>'extended')::bigint is distinct from serial then
     s:=s||jsonb_build_object('bossDeadline',deadline+3000,'bossDuration',coalesce((s->>'bossDuration')::numeric,30)+3);
     e:=e||jsonb_build_object('extended',serial);
   end if;
   s:=jsonb_set(s,'{moonHP}',to_jsonb(hp-power::bigint));
   e:=e||jsonb_build_object('readyAt',ms+1000*cooldown,'attacks',attacks,'lastDamage',power,'target',serial);
 else raise exception 'Обнови страницу игры';end if;
 if op in ('solve','restore') then
   if not (s->'ownedMoons' ? 'eclipse') then
     s:=jsonb_set(s,'{ownedMoons}',(s->'ownedMoons')||'["eclipse"]'::jsonb);
     e:=e-'attacks';
   end if;
   s:=jsonb_set(s,'{moonLevels,eclipse}',to_jsonb(n));
 end if;
 return jsonb_set(s,'{prestige,eclipse}',e);
end $$;
revoke all on function private.eclipse_step(jsonb,text,int,int[],bigint) from public,anon,authenticated;
do $test$
declare s jsonb:='{"prestige":{},"currentLevel":750,"runMaxLevel":750,"ownedMoons":["clone","normal"],"moonLevels":{},"maxSlots":1,"activeMoons":["normal"],"finalDamage":100,"moonHP":2500,"maxHP":10000,"bossDeadline":50000,"moonSerial":1,"clickCount":5}';
 i int; shots jsonb; moves int[]; pattern int; refused boolean:=false;
begin
 for i in 0..9 loop
   pattern:=(array[5,11,21,51,93,147,181,219,683,887])[i+1];
   select array_agg(k order by k) into moves from generate_series(0,9) k where (pattern & (1<<k))<>0;
   s:=private.eclipse_step(s,'solve',i,moves,100);
   if s#>>'{moonLevels,eclipse}' is distinct from (i+1)::text or jsonb_array_length(s->'ownedMoons')<>3 then raise exception 'ownership';end if;
   shots:=private.eclipse_step(s||'{"activeMoons":["eclipse"]}'::jsonb,'pulse',i+1,'{}',100);
   if (shots#>>'{prestige,eclipse,lastDamage}')::int is distinct from (array[300,400,500,650,650,650,750,850,850,1000])[i+1]
     then raise exception 'phase % invalid',i;end if;
 end loop;
 begin perform private.eclipse_step(s,'pulse',10,'{}',100);
 exception when raise_exception then refused:=true;end;
 if not refused then raise exception 'reserve triggered';end if;
 if shots->>'bossDeadline'<>'53000' then raise exception 'boss duration';end if;
 if shots->>'moonHP'<>'1500' then raise exception 'current HP'; end if;
 if private.eclipse_step(shots,'pulse',10,'{}',5000)<>shots then raise exception 'idle';end if;
 shots:=shots||'{"clickCount":6}'::jsonb;
 if private.eclipse_step(shots,'pulse',10,'{}',4000)<>shots then raise exception 'cooldown';end if;
 shots:=private.eclipse_step(shots,'pulse',10,'{}',4100);
 if shots->>'bossDeadline'<>'53000' or shots->>'moonHP'<>'900' then raise exception 'repeated boss';end if;
 shots:=private.eclipse_step(shots||'{"moonHP":1,"clickCount":7}'::jsonb,'pulse',10,'{}',8300);
 if shots->>'moonHP'<>'1' then raise exception 'lethal';end if;
end $test$;
