/*
 * Everroot Valley — original native-resolution seasonal terrain artwork.
 * Art-only offline generator. Requires Node >=20 and ImageMagick 7 CLI.
 * Usage: node docs/art/seasonal_terrain_source.mjs [repoRoot] [outputRoot]
 * The original atlas is read only as a layout/alpha contract and to pass
 * through unaffected cells unchanged. New material pixels are drawn here.
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const repo=path.resolve(process.argv[2]??'.'), out=path.resolve(process.argv[3]??repo);
const basePath=path.join(repo,'public/assets/tiles/farm_tileset.png');
const run=(args,input)=>{const r=spawnSync('magick',args,{input,maxBuffer:32*1024*1024});if(r.status!==0)throw Error(r.stderr.toString());return r.stdout;};
const base=run([basePath,'-alpha','on','-depth','8','rgba:-']);
if(base.length!==256*128*4)throw Error('Atlas contract: expected 256x128 RGBA');
const P={
  spring:{grass:['#789650','#71904b','#85a256','#668948','#96ae67'],dirt:['#b99268','#a98661','#c5a477','#987754'],stone:['#9c9688','#aaa394','#817d72','#b7ad9b','#8d8676'],sand:['#d1b480','#bea16e','#e1c48d'],leaf:['#587f33','#729b3d','#9dbe54','#335a2b'],forest:['#355736','#496e3b','#668646','#243e2e','#82964e'],flowers:['#f6d47b','#e3a2bd','#f6ecd8','#819ccf'],reeds:['#727940','#8f9e44','#b4a05d']},
  summer:{grass:['#658f4e','#60874a','#739b54','#507d41','#8aa960'],dirt:['#b89765','#a7875c','#c4a674','#977a55'],stone:['#a39c89','#afa88e','#87816f','#bdb49e','#988e78'],sand:['#d6ba84','#c2a56f','#e3c88c'],leaf:['#417b36','#629a46','#8bb45b','#2d592c'],forest:['#294f35','#3d6b3a','#5a8a49','#213c2d','#749950'],flowers:['#f0cd61','#e599a7','#f8edd5','#85b6cf'],reeds:['#65833c','#93a650','#ba9b5a']},
  autumn:{grass:['#a09557','#978b4e','#aea260','#89804a','#c0ab6a'],dirt:['#b28a5f','#a27b58','#c59a6c','#916a4d'],stone:['#9b9281','#b0a08a','#7e756a','#c0b19a','#93836e'],sand:['#c8ad7a','#b49869','#d7b987'],leaf:['#8b7134','#b08a39','#d3a34c','#624c31'],forest:['#73532e','#96733a','#b48b43','#513e30','#ca9e52'],flowers:['#dca05a','#b75e4d','#edd2a1','#bca196'],reeds:['#826e3e','#b09a54','#9b6741']},
  winter:{grass:['#d4dedc','#c9d5d7','#e2e8e3','#b9c9ce','#f1f0e6'],dirt:['#b8b5a5','#a6a79c','#c9c8b8','#93998f'],stone:['#a8b4b5','#b9c5c4','#8f9e9f','#d4ddda','#9faead'],sand:['#aeb9b7','#a0adae','#d6dfda'],leaf:['#8b9484','#bfcfcc','#e6ece5','#687e7f'],forest:['#4e6766','#6e8985','#b0c2bd','#3a5257','#e4e9e2'],flowers:['#dbe6e4','#b9cad0','#f5f3e8','#c5d8e0'],reeds:['#7f8d86','#aabdb8','#897a62']},
};
const rgba=c=>Array.isArray(c)?c:[...c.slice(1).match(/../g).map(v=>parseInt(v,16)),255];
const newTile=()=>Buffer.alloc(16*16*4);
const set=(b,x,y,c)=>{if(x<0||y<0||x>15||y>15)return;const i=(y*16+x)*4;b.set(rgba(c),i);};
const get=(b,x,y)=>b.subarray((y*16+x)*4,(y*16+x+1)*4);
const fill=(b,c)=>{for(let y=0;y<16;y++)for(let x=0;x<16;x++)set(b,x,y,c);return b;};
function rng(seed){let x=seed>>>0;return()=>((x=Math.imul(x,1664525)+1013904223>>>0)/4294967296);}
function randomInt(r,n){return Math.floor(r()*n);}
function pixelLine(b,x0,y0,x1,y1,c){let dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1,err=dx+dy;while(true){set(b,x0,y0,c);if(x0===x1&&y0===y1)break;const e=2*err;if(e>=dy){err+=dy;x0+=sx;}if(e<=dx){err+=dx;y0+=sy;}}}
const wrap=v=>(v+16)%16;
function cluster(b,x,y,pts,c,periodic=true){for(const [u,v] of pts)set(b,periodic?wrap(x+u):x+u,periodic?wrap(y+v):y+v,c)}
const blobs=[[[0,0],[1,0],[0,1]],[[0,0],[1,0],[2,0],[1,1]],[[0,0],[0,1],[1,1]],[[0,0],[1,0]]];
function mix(a,b,t){let x=rgba(a),y=rgba(b);return x.map((v,i)=>i===3?255:Math.round(v*(1-t)+y[i]*t));}
function ground(p,id,season,shadow=false){
  const r=rng(81234+id*677),b=fill(newTile(),p.grass[shadow?1:0]);
  const baseC=p.grass[shadow?1:0],shade=shadow?0.62:1;
  for(let n=0;n<(id===3?22:15);n++){
    const x=randomInt(r,16),y=randomInt(r,16);
    let c=p.grass[n%3===0?2:1]; if(shadow)c=mix(baseC,c,shade);
    cluster(b,x,y,blobs[randomInt(r,blobs.length)],c);
  }
  // sparse individual tufts / snow facets; no tile-wide diagonal or grid
  for(let n=0;n<(id===3?7:4);n++){
    const x=2+randomInt(r,12),y=2+randomInt(r,12);
    if(season==='winter'){
      cluster(b,x,y,[[0,0],[1,0],[1,-1]],p.grass[2],false);
      set(b,x+1,y-1,p.grass[4]);
    } else {
      set(b,x,y,p.grass[3]);set(b,x,y-1,p.grass[2]);
      if(n%2===0)set(b,x+1,y-1,p.grass[4]);
      if(season==='autumn'&&n===0)set(b,x+1,y,p.leaf[2]);
    }
  }
  return b;
}
function soil(p,variant=0){
  const b=fill(newTile(),p.dirt[0]),r=rng(46591+variant*1949);
  for(let n=0;n<16;n++)cluster(b,randomInt(r,16),randomInt(r,16),blobs[randomInt(r,4)],p.dirt[n%4===0?2:1]);
  for(let n=0;n<3;n++){const x=randomInt(r,16),y=randomInt(r,16);set(b,x,y,p.dirt[3]);set(b,wrap(x+1),y,p.dirt[1]);}
  return b;
}
function sand(p){const r=rng(882),b=fill(newTile(),p.sand[0]);for(let n=0;n<16;n++)cluster(b,randomInt(r,16),randomInt(r,16),blobs[n%4],p.sand[n%3===0?2:1]);return b;}
function stone(p,variant=0){
  let b=fill(newTile(),p.stone[2]);
  // Staggered, irregular rounded flagstones, returning at the tile seam.
  const r=rng(90117),centers=[];
  for(let y=0;y<4;y++)for(let x=0;x<3;x++)centers.push({x:(x*5+1+(y%2)*2)%16+(r()-.5)*1.2,y:y*4+1+(r()-.5)*1.2,v:randomInt(r,3)});
  const tor=(a,b)=>Math.min(Math.abs(a-b),16-Math.abs(a-b));
  const owner=(x,y)=>{let a=Infinity,second=Infinity,key=0;centers.forEach((c,i)=>{let d=tor(x,c.x)**2+tor(y,c.y)**2*.9;if(d<a){second=a;a=d;key=i;}else if(d<second)second=d;});return [key,second-a];};
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
    const [i,delta]=owner(x,y);
    const c=centers[i];const up=owner(x,wrap(y-1))[0],left=owner(wrap(x-1),y)[0],down=owner(x,wrap(y+1))[0],right=owner(wrap(x+1),y)[0];
    let col=p.stone[c.v===2?1:0];
    if(delta<.85)col=p.stone[4];
    else if(up!==i||left!==i)col=mix(col,p.stone[3],.58);
    else if(down!==i||right!==i)col=mix(col,p.stone[2],.55);
    if(variant&&x>=2&&x<=13&&y>=2&&y<=13&&((x*13+y*7)%29===0))col=mix(col,p.stone[3],.42);
    set(b,x,y,col);
  }
  return b;
}
function forest(p,variant,season){
  const b=fill(newTile(),p.forest[0]),r=rng(5401+variant*98);
  for(let n=0;n<44;n++){
    const x=randomInt(r,16),y=randomInt(r,16);
    const shape=[[0,0],[1,0],[2,0],[-1,1],[0,1],[1,1],[2,1],[0,2],[1,2]];
    cluster(b,x,y,shape,p.forest[n%6===0?3:n%3===0?2:1]);
    cluster(b,x,y-1,[[0,0],[1,0]],p.forest[n%5===0?4:2]);
    if(season==='winter'&&n%4===0)set(b,wrap(x),wrap(y-1),p.forest[4]);
  }
  return b;
}
function flowers(p,id,season){
  const b=newTile(),r=rng(9501+id),reeds=id===29;
  const stems=reeds?3:id===11?6:id===12?3:3+id%2;
  for(let n=0;n<stems;n++){
    const x=3+n*(stems>4?2:3),y=11+randomInt(r,3),h=reeds?5+randomInt(r,4):3+randomInt(r,5);
    const topX=x+(n%2?-1:1),topY=y-h;
    pixelLine(b,x,y,topX,topY,reeds?p.reeds[0]:p.leaf[0]);
    if(season==='winter'){
      set(b,topX,topY,p.leaf[2]);
      if(n%2===0)set(b,topX+1,topY,p.grass[4]);
      if(reeds){set(b,topX,topY-1,p.reeds[2]);set(b,topX,topY-2,p.reeds[2]);}
    }else if(reeds){
      set(b,topX,topY-1,p.reeds[2]);set(b,topX,topY-2,p.reeds[2]);set(b,topX,topY,p.reeds[1]);
      set(b,x-1,y-2,p.reeds[1]);
    }else if(id===11||id===12){
      set(b,topX,topY,p.leaf[2]);set(b,topX+1,topY-1,p.leaf[1]);set(b,x-1,y-2,p.leaf[1]);set(b,x+1,y-3,p.leaf[1]);
      if(id===12){set(b,topX-1,topY-1,p.leaf[2]);set(b,topX,topY+1,p.leaf[2]);}
    }else {
      const petal=p.flowers[id===13?0:id===14?1:id===15?2:3];
      set(b,topX-1,topY,petal);set(b,topX+1,topY,petal);set(b,topX,topY-1,petal);
      set(b,topX,topY,p.flowers[0]);set(b,x-1,y-2,p.leaf[1]);
    }
  }
  return b;
}
function oldTile(id){const t=newTile(),ox=(id%16)*16,oy=Math.floor(id/16)*16;for(let y=0;y<16;y++)base.copy(t,y*64,((oy+y)*256+ox)*4,((oy+y)*256+ox+16)*4);return t;}
function putTile(atlas,id,t){const ox=(id%16)*16,oy=Math.floor(id/16)*16;for(let y=0;y<16;y++)t.copy(atlas,((oy+y)*256+ox)*4,y*64,y*64+64);}
function maskedPath(tex,maskId,p,type){
  const alpha=oldTile(maskId),b=newTile();
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
    const a=get(alpha,x,y)[3];if(!a)continue;
    let c=[...get(tex,x,y)];c[3]=a;
    // Keep the original mask geometry EXACTLY. A short inner edge is visible on closed sides.
    const edge=[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy])=>x+dx>=0&&x+dx<16&&y+dy>=0&&y+dy<16&&get(alpha,x+dx,y+dy)[3]===0);
    if(edge){let e=mix(c,type==='stone'?p.stone[4]:p.dirt[3],.38);e[3]=a;c=e;}
    set(b,x,y,c);
  }
  return b;
}
const altered=[0,1,2,3,4,5,6,7,10,11,12,13,14,15,20,21,26,29,30,31,...Array.from({length:32},(_,i)=>i+32)];
const ATLAS_DIR=path.join(out,'public/assets/tiles/seasons');fs.mkdirSync(ATLAS_DIR,{recursive:true});
const assets={};
let checks=0;
for(const [season,p] of Object.entries(P)){
  const atlas=Buffer.from(base),g0=ground(p,0,season),d0=soil(p),s0=stone(p);
  for(let i=0;i<4;i++)putTile(atlas,i,ground(p,i,season));
  putTile(atlas,4,d0);putTile(atlas,5,ground(p,5,season,true));
  putTile(atlas,6,s0);putTile(atlas,7,stone(p,1));putTile(atlas,10,sand(p));
  for(const id of [11,12,13,14,15,26,29])putTile(atlas,id,flowers(p,id,season));
  putTile(atlas,20,forest(p,0,season));putTile(atlas,21,forest(p,1,season));
  putTile(atlas,30,soil(p,1));
  const edge=newTile();
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){const cut=7+[0,0,1,1,0,-1,-1,0,1,1,0,0,-1,0,1,0][x];set(edge,x,y,y<cut?[...get(g0,x,y)]:[...get(d0,x,y)]);}
  putTile(atlas,31,edge);
  for(let mask=0;mask<16;mask++){putTile(atlas,32+mask,maskedPath(s0,32+mask,p,'stone'));putTile(atlas,48+mask,maskedPath(d0,48+mask,p,'dirt'));}
  const name=path.join(ATLAS_DIR,'farm_'+season+'.png');
  fs.writeFileSync(name,run(['-size','256x128','-depth','8','rgba:-','-define','png:color-type=6','png:-'],atlas));
  assets[season]=atlas;
}
// Contract checks, independent from the runtime registry.
const cell=(buf,id)=>{let t=newTile(),ox=(id%16)*16,oy=Math.floor(id/16)*16;for(let y=0;y<16;y++)buf.copy(t,y*64,((oy+y)*256+ox)*4,((oy+y)*256+ox+16)*4);return t;};
const assert=(v,msg)=>{checks++;if(!v)throw Error(msg);};
const opaque=[0,1,2,3,4,5,6,7,8,9,10,20,21,22,23,24,25,30,31,47,63];
for(const [season,atlas] of Object.entries(assets)){
  const file=path.join(ATLAS_DIR,'farm_'+season+'.png');
  const decoded=run([file,'-alpha','on','-depth','8','rgba:-']);
  assert(decoded.equals(atlas),season+' encode/decode');
  for(let id=0;id<128;id++){
    const c=cell(atlas,id),orig=oldTile(id);
    if(!altered.includes(id))assert(c.equals(orig),season+' unchanged '+id);
    if(opaque.includes(id))assert(c.every((a,j)=>j%4!==3||a===255),season+' opaque '+id);
    if(id>=32&&id<64)assert(c.every((a,j)=>j%4!==3||a===orig[j]),season+' mask geometry '+id);
    if([11,12,13,14,15,26,29].includes(id))assert(c.some((a,j)=>j%4===3&&a===0)&&c.some((a,j)=>j%4===3&&a===255),season+' transparent overlay '+id);
  }
}
for(const [season,atlas] of Object.entries(assets))for(const [other,b] of Object.entries(assets))if(season!==other)assert(!cell(atlas,0).equals(cell(b,0)),season+' grass distinct from '+other);
// Four static samples of real atlas pixels (not an engine screenshot).
const W=12*16,H=9*16,G=8, PW=W*2+G,PH=H*2+G;
const preview=Buffer.alloc(PW*PH*4);for(let i=0;i<preview.length;i+=4)preview.set([45,38,31,255],i);
function blit(atlas,id,tx,ty,ox,oy){
  const t=cell(atlas,id);
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
    const a=t[(y*16+x)*4+3];if(!a)continue;
    const di=((oy+ty*16+y)*PW+ox+tx*16+x)*4;preview.set(t.subarray((y*16+x)*4,(y*16+x)*4+4),di);
  }
}
const dirt=new Set(),stones=new Set();
for(let x=0;x<12;x++)dirt.add(x+',4');
for(let y=4;y<9;y++)dirt.add('5,'+y);
for(let y=0;y<4;y++)stones.add('5,'+y);
for(let x=5;x<12;x++)stones.add(x+',2');
const mask=(set,x,y)=>[[0,-1,1],[1,0,2],[0,1,4],[-1,0,8]].reduce((m,[dx,dy,k])=>m+(set.has((x+dx)+','+(y+dy))?k:0),0);
Object.entries(assets).forEach(([season,a],n)=>{
  const ox=(n%2)*(W+G),oy=Math.floor(n/2)*(H+G),r=rng(55571);
  for(let y=0;y<9;y++)for(let x=0;x<12;x++){
    const k=x+','+y;blit(a,randomInt(r,4),x,y,ox,oy);
    if(y===0&&x<4){blit(a,x%2?20:21,x,y,ox,oy);continue;}
    if(x<=2&&y>=6){blit(a,x===2||y===6?9:8,x,y,ox,oy);if(x===1&&y===6)blit(a,28,x,y,ox,oy);continue;}
    if(dirt.has(k)){blit(a,48+mask(dirt,x,y),x,y,ox,oy);continue;}
    if(stones.has(k)){blit(a,32+mask(stones,x,y),x,y,ox,oy);continue;}
    if(x>=8&&x<=10&&y>=6&&y<=7){blit(a,(x+y)%3===0?25:24,x,y,ox,oy);continue;}
    if((x===3&&y===2)||(x===10&&y===3)||(x===7&&y===7)||(x===1&&y===3)||(x===11&&y===6))blit(a,[11,12,13,14,15,26][(x+y)%6],x,y,ox,oy);
    if(x===3&&y===7)blit(a,29,x,y,ox,oy);
  }
});
const previewDir=path.join(out,'docs/art');fs.mkdirSync(previewDir,{recursive:true});
fs.writeFileSync(path.join(previewDir,'seasonal_terrain_preview.png'),run(['-size',PW+'x'+PH,'-depth','8','rgba:-','-scale','300%','-define','png:color-type=6','png:-'],preview));
console.log('OK: '+checks+' checks; four seasonal atlases; '+altered.length+' redesigned tile positions per season.');
