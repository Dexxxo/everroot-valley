// Technical native-size export of the original generated vegetation art.
// Usage: node docs/art/seasonal_vegetation_export.mjs [repoRoot]
// Requires Node >=20 + ImageMagick 7, no runtime dependencies.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
const root=path.resolve(process.argv[2]??'.'),source=path.join(root,'docs/art/seasonal_vegetation_source.png');
const run=(args,input)=>{const r=spawnSync('magick',args,{input,maxBuffer:32*1024*1024});if(r.status!==0)throw Error(r.stderr.toString());return r.stdout;};
const W=1254,H=1254,src=run([source,'-alpha','on','-depth','8','rgba:-']);
if(src.length!==W*H*4)throw Error('Unexpected source dimensions');
const xs=[0,360,670,940,W],ys=[0,310,620,930,H];
const species=[['oak_broad',64,64],['orchard_apple',56,64],['spruce_full',48,64],['berry_shrub',48,32]];
const seasons=['spring','summer','autumn','winter'];
const out=path.join(root,'public/assets/vegetation/seasons');fs.mkdirSync(out,{recursive:true});
const bbox=(col,row)=>{
  let x0=xs[col+1],x1=xs[col],y0=ys[row+1],y1=ys[row];
  for(let y=ys[row];y<ys[row+1];y++)for(let x=xs[col];x<xs[col+1];x++)if(src[(y*W+x)*4+3]>140){
    x0=Math.min(x0,x);x1=Math.max(x1,x+1);y0=Math.min(y0,y);y1=Math.max(y1,y+1);
  }
  if(x1<=x0||y1<=y0)throw Error('Empty source sprite');
  return {x:Math.max(xs[col],x0-2),y:Math.max(ys[row],y0-2),w:Math.min(xs[col+1],x1+2)-Math.max(xs[col],x0-2),h:Math.min(ys[row+1],y1+2)-Math.max(ys[row],y0-2)};
};
let checks=0;const assert=(v,m)=>{checks++;if(!v)throw Error(m);};
const png=(buf,w,h)=>run(['-size',w+'x'+h,'-depth','8','rgba:-','-define','png:color-type=6','png:-'],buf);
const exportInfo=[];
const previewW=4*68,previewH=4*68,preview=Buffer.alloc(previewW*previewH*4);
for(let i=0;i<preview.length;i+=4)preview.set([102,128,78,255],i);
function copy(dst,dw,src,sw,sh,x0,y0){for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const si=(y*sw+x)*4,di=((y+y0)*dw+x+x0)*4;if(src[si+3])dst.set(src.subarray(si,si+4),di);}}
species.forEach(([id,fw,fh],col)=>{
  const boxes=seasons.map((_,row)=>bbox(col,row));
  // Fixed scale per species throughout the year. Box-filter area sampling only
  // for export from the high-res source; final game sampling must use nearest.
  const scale=Math.min((fw-4)/Math.max(...boxes.map(b=>b.w)),(fh-4)/Math.max(...boxes.map(b=>b.h)));
  const atlas=Buffer.alloc(fw*4*fh*4);const frames=[];
  boxes.forEach((b,row)=>{
    const tw=Math.round(b.w*scale),th=Math.round(b.h*scale);
    const data=run([source,'-crop',b.w+'x'+b.h+'+'+b.x+'+'+b.y,'+repage','-alpha','on','-filter','box','-resize',tw+'x'+th+'!','-depth','8','rgba:-']);
    assert(data.length===tw*th*4,id+' resize');
    // Pixel-sprite alpha: transparent or fully opaque. Remove low-alpha halo.
    for(let i=0;i<data.length;i+=4){if(data[i+3]<128)data.fill(0,i,i+4);else data[i+3]=255;}
    const frame=Buffer.alloc(fw*fh*4);
    // Anchor by the meaningful trunk/base, centered and two pixels above frame bottom.
    copy(frame,fw,data,tw,th,Math.floor((fw-tw)/2),fh-th-2);
    const visible=frame.filter((v,i)=>i%4===3&&v===255).length;
    assert(visible>25,id+' visible');
    assert(frame.every((a,i)=>i%4!==3||a===0||a===255),id+' binary alpha');
    for(let y=0;y<fh;y++)for(let x=0;x<fw;x++)if(y===0||y===fh-1||x===0||x===fw-1)assert(frame[(y*fw+x)*4+3]===0,id+' transparent border');
    copy(atlas,fw*4,frame,fw,fh,row*fw,0);
    copy(preview,previewW,frame,fw,fh,col*68+Math.floor((68-fw)/2),row*68+66-fh);
    frames.push({season:seasons[row],sourceBounds:b,visiblePixels:visible});
  });
  const file=path.join(out,id+'.png');fs.writeFileSync(file,png(atlas,fw*4,fh));
  const decode=run([file,'-alpha','on','-depth','8','rgba:-']);assert(decode.equals(atlas),id+' encode/decode');
  exportInfo.push({id:'veg.seasonal.'+id,file:'public/assets/vegetation/seasons/'+id+'.png',size:[fw*4,fh],frame:[fw,fh],anchor:[0.5,1],frames});
});
fs.writeFileSync(path.join(root,'docs/art/seasonal_vegetation_preview.png'),run(['-size',previewW+'x'+previewH,'-depth','8','rgba:-','-scale','300%','-define','png:color-type=6','png:-'],preview));
console.log('OK: '+checks+' checks, '+species.length+' atlases, '+species.length*4+' frames');
console.log(JSON.stringify(exportInfo));
