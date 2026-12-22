// Everroot Valley: technical export of original lifecycle artwork.
// node docs/art/tree_lifecycle_export.mjs [repoRoot] (Node >=20, ImageMagick 7).
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const root=path.resolve(process.argv[2]??'.'),source=path.join(root,'docs/art/tree_lifecycle_source.png'),W=1278,H=1230;
const run=(args,input)=>{const r=spawnSync('magick',args,{input,maxBuffer:32*1024*1024});if(r.status!==0)throw Error(r.stderr.toString());return r.stdout;};
const src=run([source,'-alpha','on','-depth','8','rgba:-']);if(src.length!==W*H*4)throw Error('Unexpected source size');
const rows=[[0,321,[0,320,720,990,W]],[321,640,[0,320,720,990,W]],[640,900,[0,322,635,948,W]],[900,H,[0,320,604,1005,W]]];
// [frame name, maximum visible native width, maximum visible native height]
const spec=[
 ['oak_stump',28,27],['oak_log_h',60,28],['oak_log_v',30,60],['oak_sapling',19,27],
 ['pine_stump',27,27],['pine_log_h',60,28],['pine_log_v',30,60],['pine_sapling',19,27],
 ['wood_pickup',21,21],['wood_split',21,21],['wood_chips',29,16],['fallen_branch',44,29],
 ['oak_stump_snow',30,29],['pine_stump_snow',28,29],['log_h_snow',60,28],['log_v_snow',30,60]
];
const A=Buffer.alloc(256*256*4);let checks=0;
function assert(v,m){checks++;if(!v)throw Error(m);}
function blit(dst,dw,src,sw,sh,ox,oy){for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const i=(y*sw+x)*4;if(src[i+3])dst.set(src.subarray(i,i+4),((oy+y)*dw+ox+x)*4);}}
const manifest=[];
spec.forEach(([id,mw,mh],n)=>{
 const row=Math.floor(n/4),col=n%4,[ry0,ry1,xs]=rows[row],rx0=xs[col],rx1=xs[col+1];
 let x0=rx1,y0=ry1,x1=rx0,y1=ry0;
 for(let y=ry0;y<ry1;y++)for(let x=rx0;x<rx1;x++)if(src[(y*W+x)*4+3]>140){x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);}
 assert(x1>x0&&y1>y0,id+' source nonempty');
 x0=Math.max(rx0,x0-2);x1=Math.min(rx1,x1+2);y0=Math.max(ry0,y0-2);y1=Math.min(ry1,y1+2);
 const bw=x1-x0,bh=y1-y0,scale=Math.min(mw/bw,mh/bh),tw=Math.round(bw*scale),th=Math.round(bh*scale);
 const data=run([source,'-crop',bw+'x'+bh+'+'+x0+'+'+y0,'+repage','-alpha','on','-filter','box','-resize',tw+'x'+th+'!','-depth','8','rgba:-']);
 for(let i=0;i<data.length;i+=4){if(data[i+3]<128)data.fill(0,i,i+4);else data[i+3]=255;}
 const frame=Buffer.alloc(64*64*4);blit(frame,64,data,tw,th,Math.floor((64-tw)/2),62-th);
 assert(frame.some((v,i)=>i%4===3&&v===255),id+' sprite visible');
 assert(frame.every((v,i)=>i%4!==3||v===0||v===255),id+' clean pixel alpha');
 for(let y=0;y<64;y++)for(let x=0;x<64;x++)if(x===0||x===63||y===0||y===63)assert(frame[(y*64+x)*4+3]===0,id+' transparent frame border');
 blit(A,256,frame,64,64,col*64,row*64);
 manifest.push({name:id,frameIndex:n,sourceBounds:[x0,y0,bw,bh],exportVisibleSize:[tw,th]});
});
const file=path.join(root,'public/assets/vegetation/seasons/tree_lifecycle.png');
fs.mkdirSync(path.dirname(file),{recursive:true});
fs.writeFileSync(file,run(['-size','256x256','-depth','8','rgba:-','-define','png:color-type=6','png:-'],A));
assert(run([file,'-alpha','on','-depth','8','rgba:-']).equals(A),'atlas roundtrip');
const preview=Buffer.alloc(A.length);for(let i=0;i<preview.length;i+=4)preview.set([108,137,83,255],i);blit(preview,256,A,256,256,0,0);
fs.writeFileSync(path.join(root,'docs/art/tree_lifecycle_preview.png'),run(['-size','256x256','-depth','8','rgba:-','-scale','300%','-define','png:color-type=6','png:-'],preview));
console.log('OK: '+checks+' checks, '+manifest.length+' frames, atlas 256×256');
console.log(JSON.stringify(manifest));
