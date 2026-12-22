// Native-size technical export of the original Everroot Valley resource lifecycle art.
// Usage: node docs/art/rock_weed_lifecycle_export.mjs [repoRoot]
// Node >=20 + ImageMagick 7. No runtime dependencies or registry writes.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const root=path.resolve(process.argv[2]??'.'),source=path.join(root,'docs/art/rock_weed_lifecycle_source.png');
const W=1269,H=1240,FW=32,FH=32,AW=128,AH=128;
const cols=[0,318,637,952,W],rows=[0,304,615,935,H];
const run=(args,input)=>{let r=spawnSync('magick',args,{input,maxBuffer:32*1024*1024});if(r.status!==0)throw Error(r.stderr.toString());return r.stdout;};
const raw=run([source,'-alpha','on','-depth','8','rgba:-']);if(raw.length!==W*H*4)throw Error('Unexpected source dimensions');
const spec=[['small_intact',16,16],['small_cracked',16,16],['small_deep_crack',16,16],['small_rubble',16,16],
 ['large_intact',30,30],['large_cracked',30,30],['large_deep_crack',30,30],['large_rubble',30,30],
 ['stone_pickup',15,15],['quartz_pickup',15,15],['fiber_pickup',15,15],['chip_fx',22,18],
 ['weed_cut_spring',16,13],['weed_cut_summer',16,13],['weed_cut_autumn',16,13],['weed_cut_winter',16,13]];
let checks=0;const assert=(ok,msg)=>{checks++;if(!ok)throw Error(msg);};
const bbox=(n)=>{let row=Math.floor(n/4),col=n%4,rx0=cols[col],rx1=cols[col+1],ry0=rows[row],ry1=rows[row+1],x0=rx1,y0=ry1,x1=rx0,y1=ry0;
 for(let y=ry0;y<ry1;y++)for(let x=rx0;x<rx1;x++)if(raw[(y*W+x)*4+3]>140){x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);}
 assert(x1>x0&&y1>y0,'nonempty frame '+n);
 x0=Math.max(rx0,x0-2);x1=Math.min(rx1,x1+2);y0=Math.max(ry0,y0-2);y1=Math.min(ry1,y1+2);return {x:x0,y:y0,w:x1-x0,h:y1-y0};
};
const boxes=spec.map((_,i)=>bbox(i));
// Same source-to-native scale within each damaged rock sequence and cut-weed family.
const familyScale=(start,end,mw,mh)=>Math.min(mw/Math.max(...boxes.slice(start,end).map(b=>b.w)),mh/Math.max(...boxes.slice(start,end).map(b=>b.h)));
const smallScale=familyScale(0,4,16,16),largeScale=familyScale(4,8,30,30),weedScale=familyScale(12,16,16,13);
const art=Buffer.alloc(AW*AH*4),meta=[];
function blit(dst,dw,src,sw,sh,ox,oy){for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const k=(y*sw+x)*4;if(src[k+3])dst.set(src.subarray(k,k+4),((oy+y)*dw+ox+x)*4);}}
for(let n=0;n<spec.length;n++){
 const [id,mw,mh]=spec[n],b=boxes[n];
 const s=n<4?smallScale:n<8?largeScale:n>=12?weedScale:Math.min(mw/b.w,mh/b.h);
 const tw=Math.round(b.w*s),th=Math.round(b.h*s);
 const px=run([source,'-crop',b.w+'x'+b.h+'+'+b.x+'+'+b.y,'+repage','-alpha','on','-filter','box','-resize',tw+'x'+th+'!','-depth','8','rgba:-']);
 assert(px.length===tw*th*4,id+' dimensions');
 // Downsampling is source-to-native export; binary alpha for crisp pixel sprites.
 for(let i=0;i<px.length;i+=4){if(px[i+3]<128)px.fill(0,i,i+4);else px[i+3]=255;}
 const frame=Buffer.alloc(FW*FH*4);blit(frame,FW,px,tw,th,Math.floor((FW-tw)/2),FH-th-1);
 assert(frame.some((v,i)=>i%4===3&&v===255),id+' visible');
 assert(frame.every((v,i)=>i%4!==3||v===0||v===255),id+' binary alpha');
 let visible=0;for(let y=0;y<FH;y++)for(let x=0;x<FW;x++){const a=frame[(y*FW+x)*4+3];if(a)visible++;if(x===0||x===FW-1||y===0||y===FH-1)assert(a===0,id+' transparent edge');}
 assert(visible>8,id+' nontrivial coverage');
 blit(art,AW,frame,FW,FH,(n%4)*FW,Math.floor(n/4)*FH);
 meta.push({id,index:n,sourceBounds:[b.x,b.y,b.w,b.h],visiblePixels:visible,exportSize:[tw,th]});
}
const png=(buf,w,h)=>run(['-size',w+'x'+h,'-depth','8','rgba:-','-define','png:color-type=6','png:-'],buf);
const file=path.join(root,'public/assets/vegetation/lifecycle/rock_weed_lifecycle.png');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,png(art,AW,AH));
assert(run([file,'-alpha','on','-depth','8','rgba:-']).equals(art),'roundtrip pixels exact');
const getFrame=(index)=>{const b=Buffer.alloc(FW*FH*4);for(let y=0;y<FH;y++){let o=((Math.floor(index/4)*FH+y)*AW+index%4*FW)*4;art.copy(b,y*FW*4,o,o+FW*4);}return b;};
for(let i=0;i<3;i++){assert(!getFrame(i).equals(getFrame(i+1)),'small stage distinct '+i);assert(!getFrame(i+4).equals(getFrame(i+5)),'large stage distinct '+i);assert(!getFrame(i+12).equals(getFrame(i+13)),'season stubble distinct '+i);}
const preview=Buffer.alloc(art.length);for(let i=0;i<preview.length;i+=4)preview.set([110,137,84,255],i);blit(preview,AW,art,AW,AH,0,0);
fs.writeFileSync(path.join(root,'docs/art/rock_weed_lifecycle_preview.png'),run(['-size',AW+'x'+AH,'-depth','8','rgba:-','-scale','500%','-define','png:color-type=6','png:-'],preview));
console.log('OK: '+checks+' checks — 16 exact 32×32 frames; preserved common scale for damage and seasonal variants.');
console.log(JSON.stringify(meta));
