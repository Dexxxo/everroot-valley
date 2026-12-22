/**
 * Read-only offline design checker. Run from repo:
 * node docs/design/check_town_events_063.mjs
 * Optional argument: path to a folder containing matching public/data JSON files.
 * This is NOT game scheduling, pathfinding, consent or save code; no effects applied to actual runtime.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
const cfg=JSON.parse(readFileSync(new URL('./npc_town_events_063.json',import.meta.url)));
const root=process.argv[2]?resolve(process.argv[2]):new URL('../../public/data/',import.meta.url);
const read=name=>JSON.parse(readFileSync(typeof root==='string'?resolve(root,name+'.json'):new URL(name+'.json',root)));
const npcs=new Map(read('npcs').npcs.map(x=>[x.id,x]));
const festivals=new Map(read('events').festivals.map(x=>[x.id,x]));
const cast=new Map(read('cast').cast.map(x=>[x.id,x]));
const social=read('social');
const allIds=new Set(social.residents.map(x=>x.id));
const minute=s=>{assert(/^\d\d:\d\d$/.test(s));const [h,m]=s.split(':').map(Number); assert(h<24&&m<60);return h*60+m};
const pairkey=e=>e.actors.map(a=>a.npc).sort().join('|');
const nodes=(id,f)=>({...npcs.get(id).nodes,...(festivals.get(f)?.npcs?.[id]?.nodes??{})});
const match=(a,b)=>[a].flat().includes(b);
const validStat=new Set(['trust','respect','affection','resentment']);
const ids=new Set();
let checks=0;
function check(v,msg){assert(v,msg);checks++}
for(const e of cfg.events){
 check(!ids.has(e.id),e.id);ids.add(e.id);
 check(e.actors.length===2 && new Set(e.actors.map(a=>a.npc)).size===2,e.id);
 check(e.cooldownDays>=cfg.policy.minCooldownDays,e.id);
 check(e.chance>0&&e.chance<=1,e.id);
 check(minute(e.window.end)-minute(e.window.start)>=e.window.durationMinutes,e.id);
 if(e.festival)check(festivals.has(e.festival),e.festival);
 for(const a of e.actors){
  check(allIds.has(a.npc)&&npcs.has(a.npc),a.npc);
  for(const n of a.nodes)check(nodes(a.npc,e.festival)[n]&&!nodes(a.npc,e.festival)[n].hidden,a.npc+'/'+n);
 }
 for(const l of e.lines){
  check(e.actors.some(a=>a.npc===l.speaker),l.speaker);
  check(Object.hasOwn(cast.get(l.speaker).portraits.default,l.emotion),l.speaker+'/'+l.emotion);
  check(l.text.trim().length>0,l.speaker);
 }
 const pairs=new Set();
 for(const d of e.effects){
  check(d.from!==d.to&&[d.from,d.to].every(x=>e.actors.some(a=>a.npc===x)),e.id);
  check(!pairs.has(d.from+'>'+d.to),e.id);pairs.add(d.from+'>'+d.to);
  check(Object.entries(d.delta).every(([k,v])=>validStat.has(k)&&Number.isInteger(v)&&Math.abs(v)<=1),e.id);
 }
}
function condition(c,ctx) {
 if(!c)return true;
 if(c.all)return c.all.every(x=>condition(x,ctx));
 if(c.any)return c.any.some(x=>condition(x,ctx));
 if(c.not)return !condition(c.not,ctx);
 if(c.flag)return 'equals' in c?ctx.flags[c.flag]===c.equals:!!ctx.flags[c.flag];
 if(c.chapter)return ctx.chapters.includes(c.chapter);
 for(const k of ['season','weekday','weather'])if(k in c)return match(c[k],ctx[k]);
 throw new Error('Unsupported design fixture condition '+JSON.stringify(c));
}
// Deliberately simple schedule snapshot proxy: target node only, not actual arrival.
// A runtime controller must supply real position, presence, availability and route.
function target(id,ctx,m){
 const n=npcs.get(id), festival=festivals.get(ctx.festival)?.npcs?.[id];
 const variant=n.variants?.find(v=>condition(v.when,ctx));
 const schedule=festival&&condition(festival.when,ctx)?festival.schedule:(variant?.schedule??n.schedule);
 const entry=schedule.filter(v=>minute(v.at)<=m&&condition(v.when,ctx)).at(-1);
 if(!entry)return null;
 const location=nodes(id,ctx.festival)[entry.node];
 return {...location,node:entry.node,activity:entry.activity,available:true,agreed:true,arrived:true};
}
function eligible(e,ctx,actors,last={}){
 const m=ctx.minute;
 if(m<minute(e.window.start)||m+e.window.durationMinutes>minute(e.window.end))return false;
 if((e.festival??null)!==(ctx.festival??null))return false;
 if(e.weather&&!e.weather.includes(ctx.weather))return false;
 if(e.weekdays&&!e.weekdays.includes(ctx.weekday))return false;
 if(e.mode==='appointment'&&(!ctx.appointmentImplemented||!ctx.reservedMeetingArrived))return false;
 if(e.requiresStatusAny&&!e.requiresStatusAny.includes(ctx.status))return false;
 if(e.requiresNoUnresolvedSeriousConflict&&ctx.seriousConflict)return false;
 if(last[e.id]!==undefined&&ctx.day-last[e.id]<e.cooldownDays)return false;
 const p=e.actors.map(a=>actors[a.npc]);
 if(p.some((x,i)=>!x||x.hidden||!x.available||!x.agreed||!x.arrived||!e.actors[i].nodes.includes(x.node)||!e.actors[i].activities.includes(x.activity)))return false;
 if(p[0].map!==p[1].map)return false;
 if(e.mode==='nearby'&&Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)>e.maxDistance)return false;
 return true;
}
function hashRoll(seed,key){return createHash('sha256').update(seed+'|'+key).digest().readUInt32BE(0)/2**32}
const fixture=(e)=>{
 const ctx={day:24,weekday:e.weekdays?.[0]??(e.id.endsWith('seedshop_colors')?2:5),season:e.festival?.includes('summer')?'summer':'spring',weather:e.weather?.[0]??'sunny',festival:e.festival??null,minute:minute(e.window.start),flags:{'arc.fs.selin_irvin':true},chapters:[],status:'friend'};
 if(e.festival==='exhibition.selin_summer')ctx.season='summer';
 const actual=e.actors.map(a=>[a.npc,target(a.npc,ctx,ctx.minute)]);
 if(e.mode==='appointment'){
  check(!eligible(e,ctx,Object.fromEntries(actual)),e.id+' disabled by default');
  ctx.appointmentImplemented=true;ctx.reservedMeetingArrived=true;
  // Counterfactual: both accepted and reached the explicitly scheduled public node.
  for(let i=0;i<actual.length;i++){const a=e.actors[i],n=a.nodes[0];actual[i][1]={...nodes(a.npc,e.festival)[n],node:n,activity:a.activities[0],available:true,agreed:true,arrived:true}}
 }
 return {ctx,actors:Object.fromEntries(actual)}
}
const rows=[];
for(const e of cfg.events){
 const {ctx,actors}=fixture(e);
 const a=e.actors[0].npc,b=e.actors[1].npc,p=actors[a],q=actors[b];
 check(eligible(e,ctx,actors),e.id+' fixture cannot meet: '+JSON.stringify(actors));
 check(!eligible(e,ctx,{...actors,[a]:{...p,hidden:true}}),e.id+' hidden');
 check(!eligible(e,ctx,{...actors,[b]:{...q,agreed:false}}),e.id+' refusal');
 check(!eligible(e,ctx,{...actors,[b]:{...q,arrived:false}}),e.id+' not arrived');
 check(!eligible(e,ctx,{...actors,[b]:{...q,available:false}}),e.id+' busy');
 check(!eligible(e,ctx,{...actors,[b]:{...q,map:'different-map'}}),e.id+' map mismatch');
 check(!eligible(e,{...ctx,minute:minute(e.window.end)},actors),e.id+' too late');
 check(!eligible(e,ctx,actors,{[e.id]:ctx.day-1}),e.id+' cooldown');
 check(eligible(e,ctx,actors,{[e.id]:ctx.day-e.cooldownDays}),e.id+' boundary');
 if(e.festival)check(!eligible(e,{...ctx,festival:null},actors),e.id+' festival unavailable');
 else check(!eligible(e,{...ctx,festival:'festival.spring_harvest'},actors),e.id+' ordinary suppressed at festival');
 if(e.requiresNoUnresolvedSeriousConflict)check(!eligible(e,{...ctx,seriousConflict:true},actors),e.id+' serious conflict');
 if(e.mode==='nearby')check(!eligible(e,ctx,{...actors,[b]:{...q,x:q.x+1000}}),e.id+' too far');
 rows.push({template:e.id.replace('town063.',''),nodes:p.node+' / '+q.node,mode:e.mode,distance:Math.round(Math.hypot(p.x-q.x,p.y-q.y)),fixture:e.mode==='appointment'?'hypothetical reserved slot':'target-node overlap'});
}
// A design-only reservation cap: checks budget and stable deterministic order, not actual movement.
function plan(candidates,day,seed,last={}){
 const usedActors=new Set(),usedPairs=new Set(),result=[];
 const sorted=[...candidates].sort((a,b)=>b.e.priority-a.e.priority||a.e.id.localeCompare(b.e.id));
 for(const x of sorted){
  const {e,ctx,actors}=x,pair=pairkey(e);
  if(result.length>=cfg.policy.ordinaryDailyCap)break;
  if(usedPairs.has(pair)||e.actors.some(a=>usedActors.has(a.npc)))continue;
  if(!eligible(e,{...ctx,day},actors,last)||hashRoll(seed,e.id+'|'+day)>=e.chance)continue;
  result.push(e.id);usedPairs.add(pair);for(const a of e.actors)usedActors.add(a.npc);
 }
 return result;
}
const ordinary=cfg.events.filter(e=>!e.festival&&e.mode==='nearby').map(e=>({e,...fixture(e)}));
let max=0;
for(let day=1;day<=112;day++){
 const result=plan(ordinary,day,42);
 check(result.length<=2,'day cap');
 const used=result.flatMap(id=>cfg.events.find(e=>e.id===id).actors.map(a=>a.npc));
 check(new Set(used).size===used.length,'actor reserved twice');
 check(JSON.stringify(result)===JSON.stringify(plan([...ordinary].reverse(),day,42)),'determinism');
 max=Math.max(max,result.length);
}
check(max===2,'cap fixture must exercise full cap');
const absent=cfg.events.find(x=>x.id.endsWith('easel_review'));
const x=fixture(absent);const awayContext={...x.ctx,flags:{}};
const noIrvin=target('npc.irvin',awayContext,x.ctx.minute);
check(noIrvin.hidden&&!eligible(absent,x.ctx,{...x.actors,'npc.irvin':noIrvin}),'absent visitor');
console.table(rows);
console.log('PASS',checks,'design-reference assertions; static target-node fixtures only, not actual runtime schedule/pathfinding.');
