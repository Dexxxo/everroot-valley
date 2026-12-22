/**
 * Offline design reference (not game code, not a runtime dependency).
 * Run: node docs/design/check_friendship_balance_062.mjs
 * Models only the proposed gates/deltas/dedup and authored acknowledgement.
 * Does NOT run the real SocialSystem, inventories, NPCs, dialogue or save migration.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const config = JSON.parse(readFileSync(new URL('./npc_friendship_balance_062.json', import.meta.url), 'utf8'));
const catalog = new Map(config.eventCatalog.map(x => [x.id, x]));
const keys = Object.keys(config.rules.clamp);
const round = x => Math.sign(x) * Math.floor(Math.abs(x) + .5);
const clamp = (x, bounds) => Math.min(bounds[1], Math.max(bounds[0], x));
const add = (state, delta, factor = 1) => {
  for (const key of keys) state.stats[key] = clamp(state.stats[key] + round((delta[key] ?? 0) * factor), config.rules.clamp[key]);
};
function initial(profile, metDay = 1) {
  return { profile, metDay, status:'acquaintance', stats:{trust:0,respect:0,affection:0,resentment:0},
    seen:new Set(), meaningful:new Set(), talked:new Set(), gifts:[], conflict:null, requestedDay:null };
}
function talk(s, day) {
  if (s.talked.has(day)) return false;
  s.talked.add(day); add(s, config.baseline.dailyTalk); return true;
}
function gift(s, tier, day, birthday=false) {
  const week = day - ((day-1)%7);
  if (s.gifts.includes(day) || (!birthday && s.gifts.filter(d => d>=week && d<week+7).length >= config.baseline.gift.perWeek)) return false;
  s.gifts.push(day); add(s,config.baseline.gift.tiers[tier],birthday?config.baseline.gift.birthdayMultiplier:1); return true;
}
function event(s, type, id, day, known=true) {
  const entry=catalog.get(type);
  if(!entry || !known || s.seen.has(id)) return false;
  if(type==='repair_completed' && !s.conflict) return false;
  // This model has a single open conflict for check purposes; real game must keep a case ID per incident.
  s.seen.add(id);
  add(s,entry.baseDelta,s.profile.categoryMultipliers[entry.category]??1);
  if(entry.countsTowardMilestone) s.meaningful.add(day+'|'+entry.category);
  if(['promise_broken','disrespectful_choice','false_accusation_confirmed'].includes(type)){
    s.conflict={id,day,serious:type==='false_accusation_confirmed',repaired:false};
    s.requestedDay=null;
  }
  if(type==='repair_completed') {s.conflict.repaired=true; s.conflict=null;}
  return true;
}
function ready(s, goal, day) {
  if(s.status!==(goal==='friend'?'acquaintance':'friend'))return false;
  if(s.conflict?.serious) return false;
  const g=s.profile[goal==='friend'?'friendGate':'closeFriendGate'];
  const credits=[...s.meaningful].map(k=>k.split('|'));
  const days=new Set(credits.map(x=>x[0])), cats=new Set(credits.map(x=>x[1]));
  return s.stats.trust>=g.minTrust && s.stats.respect>=g.minRespect && s.stats.affection>=g.minAffection
    && s.stats.resentment<=g.maxResentment && day-s.metDay>=g.minDaysSinceMet
    && days.size>=g.minMeaningfulDays && cats.size>=g.minDistinctPositiveCategories;
}
function acknowledge(s,goal,day,playerAccepted,npcAccepted) {
  if(!ready(s,goal,day)||!playerAccepted||!npcAccepted)return false;
  s.status=goal;return true;
}
function requestRepair(s,day,npcAccepted) {
  if(!s.conflict || s.conflict.apologyAccepted || day-s.conflict.day<config.rules.repair.minDaysAfterConflict
    || (s.requestedDay!==null && day-s.requestedDay<config.rules.repair.minDaysBetweenRequests))return false;
  s.requestedDay=day;
  if(!npcAccepted)return false;
  add(s,config.rules.repair.acceptedApologyDelta);
  // Acknowledgement is not resolution. Subsequent requests must not grant additional effects.
  s.conflict.apologyAccepted=true;
  return true;
}
function repairRequest(s,day,npcAccepted) {
  if(s.conflict?.apologyAccepted)return false;
  return requestRepair(s,day,npcAccepted);
}
function quiet(s,quietDays) {
  if(s.conflict?.serious)return false;
  const r=config.rules.repair.gentleResentmentDecay;
  if(quietDays>=r.afterQuietDays && (quietDays-r.afterQuietDays)%r.everyDays===0){add(s,{resentment:-r.amount});return true}
  return false;
}
const snap=s=>JSON.stringify({stats:s.stats,status:s.status,meaningful:[...s.meaningful],seen:[...s.seen],conflict:s.conflict});
const rows=[]; let checks=0;
for(const p of config.residents) {
  assert(Object.keys(p.categoryMultipliers).every(k=>Number.isFinite(p.categoryMultipliers[k]))); checks++;
  for(const mode of ['talk_only','gifts_only','balanced']) {
    const s=initial(p);let friendDay=null,closeDay=null;let eventNo=0;
    for(let day=1;day<=112;day++){
      if(mode==='talk_only')talk(s,day);
      if(mode==='gifts_only' && [1,4].includes(day%7))gift(s,'love',day);
      if(mode==='balanced'){
        if([1,3,5].includes(day%7))talk(s,day);
        if(day%7===2)gift(s,'like',day);
        if([3,6].includes(day%7)){
          const kinds=['help_completed','promise_kept','public_contribution','creative_exchange','respectful_resolution'];
          event(s,kinds[eventNo%kinds.length],'test.'+(++eventNo),day);
        }
      }
      if(friendDay===null&&ready(s,'friend',day)){
        assert.equal(s.status,'acquaintance');assert(!acknowledge(s,'friend',day,true,false));
        assert(acknowledge(s,'friend',day,true,true));friendDay=day;
      }
      if(closeDay===null&&ready(s,'close_friend',day)){
        assert.equal(s.status,'friend');assert(acknowledge(s,'close_friend',day,true,true));closeDay=day;
      }
    }
    if(mode!=='balanced'){assert.equal(friendDay,null);assert.equal(closeDay,null);checks+=2}
    else{assert(friendDay>=p.friendGate.minDaysSinceMet+1 && friendDay<=56);assert(closeDay>friendDay && closeDay<=112);checks+=2}
    rows.push({npc:p.npc,mode,friendReadyDay:friendDay,closeFriendReadyDay:closeDay});
  }
  const s=initial(p);
  talk(s,2);const x=snap(s); assert(!talk(s,2));assert.equal(snap(s),x);checks+=2;
  const before=snap(s); assert(!event(s,'help_completed','e_unknown',3,false));assert.equal(snap(s),before);checks+=2;
  event(s,'help_completed','e1',3);const once=snap(s);assert(!event(s,'help_completed','e1',4));assert.equal(snap(s),once);checks+=2;
  // Category/day credit is once, even with separate real event IDs.
  event(s,'help_completed','e2',3);assert.equal(s.meaningful.size,1);checks++;
  event(s,'false_accusation_confirmed','c1',5);
  const bad=snap(s);assert(!repairRequest(s,5,true));assert.equal(snap(s),bad);checks+=2;
  assert(!repairRequest(s,7,false));assert.equal(snap(s),bad);checks+=2;
  assert(!repairRequest(s,8,true));assert(repairRequest(s,14,true));assert(s.conflict?.apologyAccepted);checks+=3;
  const after=snap(s);assert(!repairRequest(s,21,true));assert(!quiet(s,6));assert.equal(snap(s),after);checks+=3;
  gift(s,'love',14);assert(s.conflict?.serious);checks++;
  assert(event(s,'repair_completed','repair.c1',15));assert.equal(s.conflict,null);const repaired=snap(s);
  assert(!event(s,'repair_completed','repair.c1',16));assert.equal(snap(s),repaired);checks+=4;
  const r=initial(p);r.stats.resentment=100;r.stats.trust=100;talk(r,1);assert.equal(r.stats.trust,100);quiet(r,3);assert.equal(r.stats.resentment,99);assert.equal(r.stats.trust,100);checks+=3;
}
console.table(rows);
console.log('PASS',checks,'design-reference assertions. Runtime integration and migrations not tested.');
