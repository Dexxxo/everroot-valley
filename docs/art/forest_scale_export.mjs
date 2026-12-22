// Native atlas export from Everroot Valley's existing original high-resolution art.
// Usage: node docs/art/forest_scale_export.mjs [repo root]
// Game sampling remains nearest; no enlargement of the old 16/32/48px sprites.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const root=path.resolve(process.argv[2]??'.');
const magick=(args,input)=>{const r=spawnSync('magick',args,{input,maxBuffer:32*1024*1024});if(r.status!==0)throw Error(r.stderr.toString());return r.stdout;};
const rgba=(file)=>magick([file,'-alpha','on','-depth','8','rgba:-']);
const assert=(v,m)=>{if(!v)throw Error(m);};
const image=(buffer,w,h)=>magick(['-size',w+'x'+h,'-depth','8','rgba:-','-define','png:color-type=6','png:-'],buffer);
const blit=(dst,dw,src,sw,sh,ox,oy)=>{for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const i=(y*sw+x)*4;if(src[i+3])dst.set(src.subarray(i,i+4),((y+oy)*dw+x+ox)*4);}};
function bounds(data,w,x0,y0,x1,y1){
 let lx=x1,ly=y1,hx=x0,hy=y0;
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(data[(y*w+x)*4+3]>140){lx=Math.min(x,lx);ly=Math.min(y,ly);hx=Math.max(x+1,hx);hy=Math.max(y+1,hy);}
 assert(hx>lx&&hy>ly,'empty source cell');
 const x=Math.max(x0,lx-2),y=Math.max(y0,ly-2);
 return {x,y,w:Math.min(x1,hx+2)-x,h:Math.min(y1,hy+2)-y};
}
function frame(source,b,fw,fh,scale){
 const tw=Math.round(b.w*scale),th=Math.round(b.h*scale);
 assert(tw>0&&th>0&&tw<=fw-4&&th<=fh-4,'sprite exceeds cell');
 const dat=magick([source,'-crop',b.w+'x'+b.h+'+'+b.x+'+'+b.y,'+repage','-alpha','on','-filter','box','-resize',tw+'x'+th+'!','-depth','8','rgba:-']);
 for(let i=0;i<dat.length;i+=4){if(dat[i+3]<128)dat.fill(0,i,i+4);else dat[i+3]=255;}
 const out=Buffer.alloc(fw*fh*4); blit(out,fw,dat,tw,th,Math.floor((fw-tw)/2),fh-th-2);
 let low=fh,high=0,left=fw,right=0;
 for(let y=0;y<fh;y++)for(let x=0;x<fw;x++){const a=out[(y*fw+x)*4+3];assert(a===0||a===255,'nonbinary alpha');if(x===0||y===0||x===fw-1||y===fh-1)assert(a===0,'clipped edge');if(a){low=Math.min(low,y);high=Math.max(high,y+1);left=Math.min(left,x);right=Math.max(right,x+1);}}
 assert(high>low,'empty exported frame');
 return {out,visible:[right-left,high-low]};
}
function write(relative,atlas,w,h){
 const file=path.join(root,relative);fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,image(atlas,w,h));
 assert(rgba(file).equals(atlas),relative+' encode mismatch');
}
const standing=path.join(root,'docs/art/seasonal_vegetation_source.png'), src=rgba(standing);
assert(src.length===1254*1254*4,'standing source size');
const xs=[0,360,670,940,1254],ys=[0,310,620,930,1254];
// Broad crowns and rustic trunks: visible adult height target 65–88 native pixels.
const trees=[['tree_oak',0,96,96],['tree_blossom',1,88,96],['tree_pine',2,72,96]];
for(const [id,col,fw,fh] of trees){
 const bb=Array.from({length:4},(_,row)=>bounds(src,1254,xs[col],ys[row],xs[col+1],ys[row+1]));
 const scale=Math.min((fw-4)/Math.max(...bb.map(b=>b.w)),(fh-4)/Math.max(...bb.map(b=>b.h)));
 const atlas=Buffer.alloc(fw*4*fh*4);const vis=[];
 bb.forEach((b,row)=>{const f=frame(standing,b,fw,fh,scale); blit(atlas,fw*4,f.out,fw,fh,row*fw,0);vis.push(f.visible);});
 assert(vis[0][1]>=65,id+' too short in spring');
 write('public/assets/vegetation/'+id+'.png',atlas,fw*4,fh);
 console.log(id, fw+'x'+fh,JSON.stringify(vis));
}
// Keep the frame numbering, anchor and collision footprint of the existing lifecycle atlas.
// Stump and dropped wood are deliberately much smaller than the player; logs retain length.
const life=path.join(root,'docs/art/tree_lifecycle_source.png'),ls=rgba(life);
assert(ls.length===1278*1230*4,'lifecycle source size');
const rows=[[0,321,[0,320,720,990,1278]],[321,640,[0,320,720,990,1278]],[640,900,[0,322,635,948,1278]],[900,1230,[0,320,604,1005,1278]]];
const limits=[[20,17],[54,24],[28,54],[19,27],[19,16],[54,22],[26,54],[19,27],[15,12],[15,12],[20,10],[34,20],[21,18],[20,18],[54,24],[28,54]];
const atlas=Buffer.alloc(256*256*4);
for(const [n,[mw,mh]] of limits.entries()){
 const row=Math.floor(n/4),col=n%4,[y0,y1,xx]=rows[row];
 const b=bounds(ls,1278,xx[col],y0,xx[col+1],y1);
 const f=frame(life,b,64,64,Math.min(mw/b.w,mh/b.h));
 blit(atlas,256,f.out,64,64,col*64,row*64);
 console.log('lifecycle frame',n,JSON.stringify(f.visible));
}
write('public/assets/vegetation/seasons/tree_lifecycle.png',atlas,256,256);
