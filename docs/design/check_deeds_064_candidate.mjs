/** Pre-integration structural check. Optional arg: checkout of baseline data. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url));
const baseline=process.argv[2]??root;
const read=(f)=>JSON.parse(fs.readFileSync(path.join(baseline,"public/data",f),"utf8"));
const d=JSON.parse(fs.readFileSync(path.join(root,"docs/design/deeds_064_candidate.json"),"utf8"));
const {npcs}=read("npcs.json"),{items}=read("items.json"),{quests}=read("quests.json"),social=read("social.json");
const defs=new Map(social.friendship.events.map(x=>[x.id,x])),npcMap=new Map(npcs.map(x=>[x.id,x])),itemMap=new Map(items.map(x=>[x.id,x])),questMap=new Map(quests.map(x=>[x.id,x]));
let checks=0;
function ck(v,msg){assert.ok(v,msg);checks++}
function eq(a,b,msg){assert.deepEqual(a,b,msg);checks++}
const seen=new Set(),flags=new Set(),taskMap=new Map();
function unique(s,id,msg){ck(!s.has(id),msg+" "+id);s.add(id)}
function validateFragment(steps,npc,type,event,{conflict,mail=false,completeFlag}={}){
  ck(Array.isArray(steps)&&steps.length>0,"fragment exists");
  eq(steps.at(-1).op,"end","fragment end");
  ck(steps.every(x=>["show","say","narrate","effects","end"].includes(x.op)),"supported ops");
  if(mail)ck(steps.every(x=>x.op!=="show"&&x.op!=="say"),"mail not fake presence");
  else{eq(steps[0].op,"show","portrait");eq(steps[0].character,npc,"correct NPC");ck(steps.some(x=>x.op==="say"&&x.character===npc&&x.text),"authored text");}
  const ef=steps.flatMap(x=>x.effects??[]),m=ef.findIndex(x=>x.memory),dd=ef.findIndex(x=>x.deed);
  ck(m>=0&&dd>m,"memory first, then deed");
  eq(ef[m].memory.owner,npc,"knowledge owner");
  eq(ef[m].memory.event,event,"knowledge event");
  eq(ef[dd].deed.npc,npc,"deed owner");
  eq(ef[dd].deed.event,event,"deed event");
  eq(ef[dd].deed.type,type,"deed type");
  eq(ef[dd].deed.legacy,false,"single authoritative delta");
  ck(!ef.some(x=>x.relationship||x.status||x.conflictResolve||x.action),"no duplicate delta, status or item effect");
  if(conflict)eq(ef[dd].deed.conflict,conflict,"repair exact conflict");
  if(completeFlag){const f=ef.findIndex(x=>x.set===completeFlag);ck(f>dd&&ef[f].value===true,"completion after memory/deed")}
}
eq(d.status,"design_candidate_not_runtime","not runtime");eq(d.tasks.length,20,"20 stages");
for(const t of d.tasks){
  unique(seen,t.event,"stable event");unique(flags,t.flags.completed,"complete flag");unique(flags,t.flags.accepted,"accept flag");
  ck(!taskMap.has(t.id),"unique quest "+t.id);taskMap.set(t.id,t);
  const n=npcMap.get(t.npc),ev=defs.get(t.deedType);ck(n&&ev?.milestone,"existing NPC and meaningful deed "+t.id);
  eq(ev.category,t.category,"category matches 06.2");
  ck(Number.isInteger(t.unlock.metDays)&&t.unlock.metDays>=3,"delayed start");
  ck(t.delivery.physicalNodes.every(k=>n.nodes[k]&&!n.nodes[k].hidden),"physical nodes exist and visible");
  if(t.delivery.mailAllowed){ck(["npc.selin","npc.irvin"].includes(t.npc),"mail only planned known correspondents");ck(t.delivery.offerWhen,"explicit authored offer");}
  for(const m of t.materials)ck(itemMap.has(m.item)&&m.quantity>0&&Number.isInteger(m.quantity),"existing resource");
  if(t.delivery.deadlineDays){ck(t.delivery.explicitCommitment&&t.delivery.allowReleaseBeforeDue&&t.delivery.canReschedule,"explicit optional deadline");eq(t.deedType,"promise_kept","promise category");ck(t.delivery.deadlineDays>=5,"reasonable in-game availability");}
  ck(t.offerChoices.some(x=>x.action==="decline"),"decline without effect");
  if(t.workChoices)ck(t.workChoices.every(x=>x.text&&x.response&&x.positive),"authored ordinary choice");
  eq(t.quest.id,t.id,"quest id");eq(t.quest.giver,t.npc,"quest giver");
  eq(t.quest.rewards?.gold??0,t.gold,"one-time QuestSystem reward");
  if(t.patchExistingQuest){eq(t.id,"quest.olden.flowerbeds","only approved existing patch");const old=questMap.get(t.id);ck(old,"old quest exists");eq(t.quest.availableWhen,old.availableWhen,"preserve prior gates");eq(t.quest.objectives[0].id,old.objectives[0].id,"preserve objective id");eq(t.quest.rewards,old.rewards,"preserve reward");}
  else ck(!questMap.has(t.id),"new quest avoids collision");
  validateFragment(t.completion.inPerson,t.npc,t.deedType,t.event,{completeFlag:t.flags.completed});
  if(t.delivery.mailAllowed)validateFragment(t.completion.onReceipt,t.npc,t.deedType,t.event,{mail:true,completeFlag:t.flags.completed});
}
for(const n of npcs){
  const tasks=d.tasks.filter(t=>t.npc===n.id);eq(tasks.length,4,"four stages "+n.id);
  const profile=social.friendship.profiles[n.id];ck(profile,"existing profile");
  const cats=new Set(tasks.map(x=>x.category));ck(cats.size>=profile.close.minDistinctPositiveCategories,"independent distinct categories");
  let prev=null,day=0;const days=[];
  for(const t of tasks){if(prev){eq(t.unlock.previous,prev.id,"chain order");ck(t.unlock.minDaysAfterPrevious>=3,"days between stages");}else ck(!t.unlock.previous,"independent first stage");
    day=Math.max(t.unlock.metDays,(prev?day+t.unlock.minDaysAfterPrevious:0))+1;days.push(day);prev=t;}
  ck(new Set(days).size>=profile.close.minMeaningfulDays,"independent learning days "+n.id);
  console.log(n.id,"categories:",[...cats].join(", "),"illustrative earliest completions after acquaintance:",days.join(","));
}
eq(d.conflicts.length,3,"three authored conflicts");const conflictIds=new Set();
for(const c of d.conflicts){
  unique(seen,c.event,"negative event");unique(seen,c.repair.event,"repair event");unique(conflictIds,c.conflictId,"conflict id");
  const t=taskMap.get(c.task);ck(t&&t.npc===c.npc&&t.optionalConflict===c.key,"specific authored parent");
  const ev=defs.get(c.type);eq(ev.conflict,c.severity,"severity from current config");eq(ev.milestone,false,"negative not milestone");
  eq(c.conflictId,"conflict:"+c.npc+":"+c.event,"FriendshipSystem exact id");
  ck(c.opening.gates.length>=2,"explicit guards");
  validateFragment(c.openingFragment,c.npc,c.type,c.event);
  eq(c.repair.requires.conflictId,c.conflictId,"repair matching case");eq(c.repair.requires.apologyAccepted,true,"apology not repair");eq(c.repair.requires.agreedRepairQuestId,c.repair.questId,"repair agreement");
  for(const v of c.repair.need)ck(itemMap.has(v.item)&&v.quantity>0,"repair existing materials");
  validateFragment(c.repair.completionFragment,c.npc,"repair_completed",c.repair.event,{conflict:c.conflictId});
  eq(defs.get("repair_completed").milestone,false,"repair not milestone");
}
eq(d.tasks.reduce((s,t)=>s+t.gold,0),315,"limited total reward");
ck(!d.tasks.some(t=>t.id==="quest.olden.registry"),"registry plot remains locked");
const visit=d.rules.irvinVisits;const irvin=npcMap.get("npc.irvin");ck(visit.proposalOnly&&visit.afterMet,"proposed independent public visit; requires approval");
ck(visit.schedule.every(s=>irvin.nodes[s.node]),"existing visit nodes");
console.log("PASS",checks,"candidate checks. Runtime not executed; category/day reachability only, not full relationship-stat simulation.");
