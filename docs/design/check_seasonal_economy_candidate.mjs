/** Pre-integration candidate check; does not execute the game. Optional argv[2]: checkout of baseline data. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {fileURLToPath} from "node:url";
const project=fileURLToPath(new URL("../../",import.meta.url));
const baseline=process.argv[2]??project;
const read=(file)=>JSON.parse(fs.readFileSync(path.join(baseline,"public/data",file),"utf8"));
const d=JSON.parse(fs.readFileSync(path.join(project,"docs/design/crops_and_items_candidate.json"),"utf8"));
const f=read("farming.json"),i=read("items.json"),e=read("economy.json"),a=read("assets.json");
let checks=0;
function check(v,msg){assert.ok(v,msg);checks++}
function equal(x,y,msg){assert.deepEqual(x,y,msg);checks++}
function unique(rows,label){const ids=rows.map(x=>x.id);equal(new Set(ids).size,ids.length,label)}
const allCrops=[...f.crops,...d.farmingAppend],allItems=[...i.items,...d.itemsAppend,...d.futureCooking_07_2.itemsAppend],newAssets=[...d.assetsAppend,...d.futureCooking_07_2.assetsAppend],allAssets=[...a.assets,...newAssets];
unique(allCrops,"crop ids");unique(allItems,"item ids");unique(allAssets,"asset ids");unique(d.futureCooking_07_2.recipes,"recipe ids");
const crops=Object.fromEntries(allCrops.map(c=>[c.id,{...c,grow:c.stages.reduce((s,x)=>s+x.days,0)}]));
const items=Object.fromEntries(allItems.map(x=>[x.id,{...x}])),assets=Object.fromEntries(allAssets.map(x=>[x.id,x]));
for(const p of d.itemPatches){check(items[p.id],"patch target "+p.id);Object.assign(items[p.id],p.replaceFields)}
const seedShop=e.shops.find(x=>x.id==="shop.seeds");const stock=[...seedShop.stock.map(x=>({...x,...d.shopPatch.existingEntriesAddSeasons.find(y=>y.item===x.item)})),...d.shopPatch.newEntries];equal(new Set(stock.map(x=>x.item)).size,stock.length,"stock entries unique");const costs=Object.fromEntries(stock.map(x=>[x.item,x.price]));
const seasons=["spring","summer","autumn","winter"];equal(seasons.map(s=>allCrops.filter(c=>c.seasons.includes(s)).length),[5,6,6,2],"crop availability");
for(const c of Object.values(crops)){
  const seed=items[c.seedItem], fruit=items[c.harvestItem],sprite=assets[c.sprite];
  check(seed?.category==="seed"&&seed.use?.type==="seed",c.id+" seed");check(fruit?.category==="crop",c.id+" fruit");check(assets[seed.icon]&&assets[fruit.icon],c.id+" icons");
  check(sprite&&sprite.frameWidth===16&&[16,32].includes(sprite.frameHeight),c.id+" sprite layout");
  for(const st of c.stages){check(Number.isInteger(st.days)&&st.days>0, c.id+" growth duration");check(Number.isInteger(st.frame)&&st.frame>=0&&st.frame<sprite.frames,c.id+" stage frame")}
  check(c.ripeFrame>=0&&c.ripeFrame<sprite.frames,c.id+" ripe frame");
  if(c.witheredFrame!==undefined)check(c.witheredFrame<sprite.frames,c.id+" dry frame");
  if(c.regrowDays)check(c.regrowDays>=1&&c.regrowDays<c.grow,c.id+" regrow");
  check(c.seasons.length&&c.seasons.every(s=>seasons.includes(s)),c.id+" valid seasons");
  const entry=stock.find(s=>s.item===c.seedItem);check(entry,c.id+" shop entry");
  equal(entry.seasons,c.seasons,c.id+" stock seasons");
  check(Number.isInteger(entry.price)&&entry.price>0&&entry.price>=seed.basePrice*2,c.id+" seed resale");
}
for(const x of d.futureCooking_07_2.recipes){
  const cost=x.ingredients.reduce((s,b)=>{check(items[b.item]&&Number.isInteger(b.quantity)&&b.quantity>0,x.id+" ingredient");return s+items[b.item].basePrice*b.quantity},0);
  check(items[x.output.item]?.category==="food"&&x.output.quantity===1&&x.output.quality===0,x.id+" output");
  check(x.sellPrice===items[x.output.item].basePrice&&x.sellPrice<=cost,x.id+" no craft arbitrage");
}
for(const x of d.futureCooking_07_2.shopAppend)check(x.price>=items[x.item].basePrice*2,x.item+" sell/buy");
for(const x of d.economyTargets_06_6.decorStockProposal.entries)check(x.price>=items[x.item].basePrice*2,x.item+" decor sell/buy");
const sig=Buffer.from([137,80,78,71,13,10,26,10]);
for(const x of newAssets){
  const b=fs.readFileSync(path.join(project,"public",x.path));check(b.subarray(0,8).equals(sig),x.id+" PNG signature");
  equal([b.readUInt32BE(16),b.readUInt32BE(20)],[x.width,x.height],x.id+" PNG dimensions");equal([b[24],b[25]],[8,6],x.id+" RGBA");
  equal(x.frames*x.frameWidth,x.width,x.id+" frames fit");equal(x.frameHeight,x.height,x.id+" frame height");
  const idats=[];for(let at=8;at+12<=b.length;){const n=b.readUInt32BE(at);const name=b.toString("ascii",at+4,at+8);if(name==="IDAT")idats.push(b.subarray(at+8,at+8+n));at+=12+n;}
  const raw=zlib.inflateSync(Buffer.concat(idats));equal(raw.length,(x.width*4+1)*x.height,x.id+" scanline length");
  const occupied=Array(x.frames).fill(0);let transparent=0;for(let y=0;y<x.height;y++){const row=y*(x.width*4+1);equal(raw[row],0,x.id+" manually authored scanline filter");for(let j=0;j<x.width;j++){if(raw[row+1+j*4+3])occupied[Math.floor(j/x.frameWidth)]++;else transparent++;}}
  check(occupied.every(x=>x>0)&&transparent>0,x.id+" each frame nonempty with alpha");
}
const season=day=>seasons[Math.floor((day-1)/28)%4];
const cfg={spring:["turnip","radish","parsnip","strawberry"],summer:["corn","tomato","cucumber","zucchini","sunflower"],autumn:["carrot","beet","pumpkin","cabbage","buckwheat"],winter:["leek","frostroot"]};
// Six watered nights per seven days, harvest is allowed on the seventh. Culture must be allowed
// both before and after the night. Cash from sales arrives at day end; no quest revenue or quality.
function nightsAvailable(c,day){let n=0;for(let t=day;t<=112&&c.seasons.includes(season(t))&&c.seasons.includes(season(t+1));t++)if(t%7!==0)n++;return n;}
function netIf(c,day){const n=nightsAvailable(c,day);if(n<c.grow)return -costs[c.seedItem];const count=c.regrowDays?1+Math.floor((n-c.grow)/c.regrowDays):1;return count*items[c.harvestItem].basePrice*(c.harvestQuantity??1)-costs[c.seedItem];}
function simulate(plots,spend){let gold=500,free=10,cells=Array(plots.max).fill(null),rows=[],lastSeason=season(1),totalHarvest=0,bought=[];
  let w={seed:0,harvest:0,gross:0,other:0,water:0,maxWater:0};
  for(let day=1;day<=112;day++){const s=season(day);if(s!==lastSeason){for(let k=0;k<cells.length;k++)if(cells[k]&&!cells[k].c.seasons.includes(s))cells[k]=null;lastSeason=s;}
    const cap=typeof plots[s]==="function"?plots[s](day):plots[s];let gross=0,water=0;
    for(let k=0;k<cells.length;k++){const a=cells[k];if(a&&a.progress>=a.c.grow){const c=a.c;gross+=items[c.harvestItem].basePrice*(c.harvestQuantity??1);w.harvest+=c.harvestQuantity??1;totalHarvest+=c.harvestQuantity??1;cells[k]=c.regrowDays?{c,progress:c.grow-c.regrowDays}:null;}}
    for(let k=0;k<cap;k++){if(cells[k])continue;let c;if(s==="spring"&&free>0&&netIf(crops["crop.turnip"],day)>=0){c=crops["crop.turnip"];free--;}else{const choices=[cfg[s][k%cfg[s].length],...cfg[s]];c=choices.map(x=>crops["crop."+x]).find(x=>netIf(x,day)>0&&costs[x.seedItem]<=gold);if(!c)continue;const price=costs[c.seedItem];gold-=price;w.seed+=price;}cells[k]={c,progress:0};}
    for(const a of cells)if(a&&a.progress<a.c.grow&&day%7!==0){a.progress++;water++;}
    w.water+=water;w.maxWater=Math.max(w.maxWater,water);gold+=gross;w.gross+=gross;
    if(spend){const m={28:[950,"watering"],56:[1600,"hoe"],84:[2400,"extension"]}[day];if(m&&gold>=m[0]+300){gold-=m[0];w.other+=m[0];bought.push({day,id:m[1],price:m[0]});}}
    check(gold>=0,"no negative wallet day "+day);check(water<=40,"base watering can capacity "+day);
    if(day%7===0){rows.push({week:day/7,season:s,seedCost:w.seed,harvestUnits:w.harvest,gross:w.gross,optionalSpend:w.other,netOperating:w.gross-w.seed,cash:gold,waterings:w.water,maxDailyWater:w.maxWater});w={seed:0,harvest:0,gross:0,other:0,water:0,maxWater:0};}}
  return {rows,cash:gold,purchases:bought,harvestUnits:totalHarvest,operatingNet:rows.reduce((a,x)=>a+x.netOperating,0),totalSeed:rows.reduce((a,x)=>a+x.seedCost,0),totalGross:rows.reduce((a,x)=>a+x.gross,0)};
}
for(const [key,result] of Object.entries({normal:simulate({spring:day=>day<=14?12:16,summer:20,autumn:24,winter:12,max:24},true),relaxed:simulate({spring:8,summer:8,autumn:10,winter:6,max:10},false)})){const {name,...expected}=d.balanceSimulation[key];equal(result,expected,key+" replicated economy model");}
check(crops["crop.corn"].seasons.includes("summer")&&crops["crop.corn"].seasons.includes("autumn")&&!crops["crop.corn"].seasons.includes("winter"),"corn continuity");
check(crops["crop.peas"].seasons.includes("spring")&&crops["crop.peas"].seasons.includes("summer"),"peas continuity");
console.log("PASS",checks,"candidate checks; 2x112-day balance model replicated; runtime not executed.");
