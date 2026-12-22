import fs from "node:fs";import zlib from "node:zlib";
import {fileURLToPath} from "node:url";
const project=fileURLToPath(new URL("../../",import.meta.url));const root=project+"public/assets/";
const palette={'.':'00000000',d:'34291fff',D:'513a27ff',b:'74512dff',B:'9a713dff',m:'b28c4dff',h:'e5c98aff',H:'f9e9beff',g:'314b27ff',G:'526b2fff',l:'729044ff',L:'9fb157ff',v:'c6ce70ff',s:'58603aff',S:'77704bff',w:'a28e63ff',W:'e3d8b8ff',e:'b3c5adff',E:'e2ead5ff',o:'ae4e24ff',O:'d8812fff',p:'f5b74bff',P:'ffe18bff',r:'803128ff',R:'b94332ff',a:'de6550ff',A:'f28e63ff',u:'663853ff',U:'9b5270ff',i:'c57a94ff',I:'eeb0baff',c:'4a7d86ff',C:'78aab4ff',k:'a3c9ceff',K:'dbedf0ff',f:'534125ff',F:'996d40ff',j:'c99b65ff',J:'f1c992ff'};
function crc32(data){let x=0xffffffff;for(const a of data){x^=a;for(let k=0;k<8;k++)x=(x>>>1)^((x&1)?0xedb88320:0);}return (x^0xffffffff)>>>0;}
function png(file,w,h,pixels){const buf=Buffer.alloc((w*4+1)*h);for(let y=0;y<h;y++)Buffer.from(pixels.subarray(y*w*4,(y+1)*w*4)).copy(buf,y*(w*4+1)+1);function chunk(n,d){let t=Buffer.from(n),head=Buffer.alloc(4),crc=Buffer.alloc(4);head.writeUInt32BE(d.length);crc.writeUInt32BE(crc32(Buffer.concat([t,d])));return Buffer.concat([head,t,d,crc]);}const hdr=Buffer.alloc(13);hdr.writeUInt32BE(w);hdr.writeUInt32BE(h,4);hdr[8]=8;hdr[9]=6;fs.writeFileSync(file,Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',hdr),chunk('IDAT',zlib.deflateSync(buf)),chunk('IEND',Buffer.alloc(0))]));}
function canvas(w,h){let data=new Uint8Array(w*h*4);return {data,w,h,put(x,y,c){if(x<0||x>=w||y<0||y>=h)throw Error('out '+[x,y,c]);const v=palette[c];if(!v)throw Error('unknown:'+c);if(c!=='.')data.set(Buffer.from(v,'hex'),(y*w+x)*4)},pattern(rows,x,y){for(let j=0;j<rows.length;j++)for(let i=0;i<rows[j].length;i++)this.put(x+i,y+j,rows[j][i]);},center(rows,x,y,w=16){for(let j=0;j<rows.length;j++){if(rows[j].length>w)throw Error('too wide '+rows[j]);this.pattern([rows[j]],x+Math.floor((w-rows[j].length)/2),y+j)}},save(path){png(root+path,w,h,data)}};}
const sprout=['..l.','gLlG','..G.','..g.'];
const seed=['.b.m.','D.f.b','.mb..'];
const flowers={
 cucumber:{height:16,stages:[['gLg','lGLlG','..g..','GllGLlG','..g...g','gLg..GLg','...gg...'],['..gLg...','gLLGlG..gLg','..gGllgLLGg','gLgGGlglGLG','GLLGgGg..g','..g..gLgG','gLlGgGllG','...gg...'],['..gLG...','gLLGlG..gLg','..gGllgLLGg','gLgGPGglGLG','GLLGpGg..g','..g..gLgP','gLlGgGllp','...gg...'],['..gLG...','gLLGlG..gLg','..gGllgLLGg','gLgGGGglGLG','GLLGgGg..g','..gGgGgLgG','gLlGgGLLlGg','...gLgLLlGg','....ggGg...']]},
 corn:{height:32,stages:[['.l.','gLGl','..G.','lLGg','..g...','..g...'],['....g...','...lG...','..lLG...','gLlGg...','..gG..lG','..gGlLLg','..gLGg..','GlGLg...','..gG....','..gG....','..gg....'],['....wv....','....vL....','....LG....','....gG....','...lLG....','gLlLGG....','..glGGlLg.','...gGLLlg.','...gGg....','..lLGG....','gLlLGGlG..','..glGLLlg.','...gGg....','...gG.....','...gg.....'],['....wv....','....vL....','....LG....','....gG....','...lLG....','gLlLGG....','..glGGlLg.','...gGLLlg.','...gGg....','..lLGG....','gLlLGGlG..','..glGLLlg.','...gGg....','...gG.....','...gg.....'],['....wW....','....vL....','....LG....','....gG....','...lLG....','gLlLGG....','..glGGlLg.','...gGLLlg.','...gGpG...','..lGPPG...','gLGlpPGg..','..glGLLlg.','...gGg....','..gGppG...','..gGpPG...','...gGg....','...gG.....','...gg.....']]},
 zucchini:{height:16,stages:[['.gLg.','gLLlG','..g..','glGlLGg','..ggg..'],['..gLg..gLg','gLLlGGgLlg','glLGLlGLlG','..gGllGLg.','gLllGgGLlGg','...gggg...'],['..gLg..gLg','gLLlGGgLlg','glLGLlGLlG','..gGllGLg.','gLllGgGLlGg','..gLllLLvG','..gGllLLLlg','...gggggg.']]},
 sunflower:{height:32,stages:[['gLlg','..G.','..G.','..g.'],['...gG...','..lLG...','...gG...','gLlGg...','..gGlLG.','...gGLlg','...gG...','...gg...'],['..glG..','gLGGGg.','gLLGlG.','..ggG..','...gG...','gLlGg...','..gGlLG.','...gGLlg','...gG...','...gG...','...gg...'],['...pPp...','..pPPPp..','.pPffFPp.','pPFjjfFPp','pPFjFfFPp','.pPffFPp.','..pPPPp..','...pPp...','...gG....','...gG....','gLlGg....','..gGlLG..','...gGLlg.','...gG....','...gG....','...gG....','...gg....']]},
 carrot:{height:16,stages:[['..l..','gLgLg','..g..','..g..'],['..lg..','gLlLgG','..gLG.','gLgGlG','..gG..','..gg..'],['..lg..','gLlLgG','..gLG.','gLgGlG','..gG..','..gG..','..pO..','..o...']]},
 beet:{height:16,stages:[['gLLg','..uG','..u.','..g.'],['.gLLg.','gLGlLG','..uG..','gLlGlG','..uG..','..gg..'],['..gLLg..','gLGlLGg.','..uG..g.','.gLlGlG.','..uGg...','..uUi...','.uUiiU.','.uuUuu.','..uuu..']]},
 cabbage:{height:16,stages:[['gLlG','lLvG','..g.','..g.'],['..gLLg..','gLvvLlGg','GLlvLLlG','gGlGLlGg','..gggg..'],['..gGlg...','gLlGgLlG.','GLvvLlvLG','gLvELVLGg'.replace('V','v'),'GLlvLLlGL','gGLGLlLGg','..ggggg..']]},
 buckwheat:{height:16,stages:[['.gL.','lLGg','..g.','..g.'],['.gLg..','gLllG.','..gG..','..gG.l','gllGLg','..gG..','..gg..'],['..iW..e.','.WIe.iW.','..glGg..','gLiWg...','..gGg...','gllGLg..','..gGg...','..gg....']]},
 leek:{height:16,stages:[['.G.','lGl','gGg','..g'],['.l.G.','lLGlG','..GlG','..gG.','..WW.','..gg.'],['G..lG...','lG.lGl.g','lLGLLgLG','.lGLlLG.','..gLGg..','..gLGg..','..eWe...','..eWe...','..WWe...','..ggg...']]},
 frostroot:{height:16,stages:[['.cC.','CkCc','..c.','..g.'],['..cC..','CkkCgc','..cCg.','cCkCgc','..cG..','..gg..'],['..cC..','CkkCgc','..cCg.','cCkCgc','..cG..','..Kk..','.kKEk.','.cKKc.','..ck..']]}
};
// Distinct mature icons, compact silhouettes and hand-assigned highlights.
const fruits={
 strawberry:['..gLg..','.gLLlg.','..gLg..','.rRaaR.','rRApaRr','rRaaARr','.rRaRr.','..rrr..'],
 tomato:['..gGg..','gLGglLG','..rRr..','.rRaaRr','rRAaaRr','rRaaRRr','.rRRRr.','..rrr..'],
 cucumber:['....gG..','...glLG.','..gLLlG.','.glLLlG.','glLLlG..','gLLlG...','gllG....','.gg.....'],
 corn:['..pP..','..pPp.','.gpPPg','gGpPpG','gGpPpG','gGLppG','gLGgGg','.gLGg.','..gg..'],
 zucchini:['.....gG..','...gLlGg.','..gLvLlG.','.gLvLlG..','gLvLlG...','gLLlG....','.gGg.....'],
 sunflower:['..pPp..','.pPPPp.','pPffFPp','pFjjfFp','pFjFffp','.pPfFp.','..pPp..','...g...'],
 carrot:['..gLg..','.lGLg..','..gG...','.oOpO..','oOppO..','oOpO...','.oO....','..o....'],
 beet:['..gLg..','.gLlG..','..uG...','.uUiiU.','uUiIiUu','uUiiUUu','.uUUUu.','..uuu..','...u...'],
 pumpkin:['...gG...','..gLg...','.oOpOOo.','oOpPOOOo','oOpPOPOo','oOpOOPOo','.oOOOOo.','..oooo..'],
 cabbage:['..gLLg..','.gLvLlG.','GLvEvLlG','gLvELvLG','gLlvLLlG','.gGLlGg.','..gggg..'],
 buckwheat:['..wWw..','.fFjFf.','fFjjjFf','fFjFjFf','fFjjFFf','.fFFFf.','..fff..'],
 leek:['....lG..','...gLG..','..lGLg..','.lGLG...','.gLG....','..eWe...','..eWe...','..WW....','..gg....'],
 frostroot:['..cCc..','.CkCgc.','..cG...','.kKEk..','cKKEKc.','cKKKkc.','.ckkc..','..c....']
};
const data=JSON.parse(fs.readFileSync(project+"docs/design/crops_and_items_candidate.json",'utf8'));
const dryMap={g:'D',G:'b',l:'S',L:'w',v:'m',e:'w',E:'h',c:'s',C:'S',k:'w',K:'h',u:'D',U:'b',i:'w',I:'h',o:'b',O:'m',p:'w',P:'h',r:'D',R:'b',a:'m',A:'h',f:'D',F:'b',j:'w',J:'h',W:'w'};
const previews=[];
flowers.corn.stages.splice(3,1); flowers.sunflower.stages.splice(0,1);
for(const c of data.farmingAppend){const key=c.id.slice(5),desc=data.assetNotes.find(x=>x.id===c.id);if(desc.source!=='new')continue;const art=flowers[key],w=16,h=art.height,frames=desc.frames;const sheet=canvas(w*frames,h);const arr=[seed,sprout,...art.stages];if(arr.length!==frames-1)throw Error(key+' '+arr.length+' != '+(frames-1));const mature=arr[arr.length-1];const dry=mature.map(s=>[...s].map(ch=>dryMap[ch]??ch).join(""));for(const [idx,rows] of [...arr,dry].entries()){sheet.center(rows,idx*16,h-1-rows.length);};sheet.save('crops/'+key+'.png');previews.push({name:key,canvas:sheet});}
const icons=[];const mini={strawberry:['.gG.','rRRr','.Ra.','..r.'],tomato:['.gG.','rRRr','raRr','.rr.'],cucumber:['...g','..lG','.lG.','gG..'],corn:['.pp.','gPpg','gppg','.gg.'],zucchini:['..Lg','.LLg','LLg.','gg..'],sunflower:['.pp.','pffp','.pp.','..g.'],carrot:['.gG.','.PO.','.Oo.','.o..'],beet:['.gG.','uIiu','uUuu','.u..'],pumpkin:['.g..','oOOo','oPoo','.oo.'],cabbage:['.lG.','gLvG','gLGg','.gg.'],buckwheat:['.jj.','fFjf','fFff','.ff.'],leek:['..lG','.lG.','.e..','.W..'],frostroot:['.Ck.','cKkc','.ck.','..c.']};
for(const [key,rows] of Object.entries(fruits)){const icon=canvas(16,16);icon.center(rows,0,Math.floor((16-rows.length)/2));icon.save('items/item_'+key+'.png');icons.push(icon);const bag=canvas(16,16);bag.center(['..dddddd..','.dHHHHHhd.','dhHHHHHhbd','dhhhhhhbbd','dHHHHHHhbd','dHHHHHHhbd','dHHHHHHhbd','dHHHHHHhbd','dhHHHHHhbd','dhhhhhhbdd','.dbbbbbdd.','..dddddd..'],0,2);bag.pattern(mini[key],6,6);bag.save('items/item_seeds_'+key+'.png');icons.push(bag);}
const W=112,H=previews.reduce((n,p)=>n+p.canvas.h+3,0)+64;const preview=canvas(W,H);function composite(src,x,y){for(let yy=0;yy<src.h;yy++)for(let xx=0;xx<src.w;xx++){let a=(yy*src.w+xx)*4;if(src.data[a+3]&&x+xx<W&&y+yy<H)preview.data.set(src.data.subarray(a,a+4),((y+yy)*W+x+xx)*4);}}let yy=0;for(const p of previews){composite(p.canvas,0,yy);yy+=p.canvas.h+3;}for(let j=0;j<icons.length;j++)composite(icons[j],(j%7)*16,yy+Math.floor(j/7)*16);png(project+"docs/art/seasonal_crop_art_preview.png",W,H,preview.data);
// Separate cooking wave (07.2); source art only, no recipe activation.
const dishes={
 radish_salad:['..gLgL..','.rRagGlg.','gLaaGgvgG','dLLLLLLLbd','.bWWWWWWb.','..bWWWWb..','...dddd...'],
 root_soup:['...d....','..d....d.','.dWWWWhd.','dOpOvOOpbd','dOOpOOOpbd','.dWWWWWWbd','..bWWWWb..','...dddd...'],
 pea_mash:['..GLLG...','.gLvLLlG.','dGLvLlGLbd','dLLLLLLLbd','.bWWWWWWb.','..bWWWWb..','...dddd...'],
 roasted_pumpkin:['...gG....','..opPoo..','.oOpPPoO.','oOPpOPOoo','dOOPOOOObd','.bWWWWWWb.','..bWWWWb..','...dddd...'],
 grain_flatbread:['...ffff...','..fjjjjf..','.fjjJjjjf.','fjjJjFjjjf','fjjjjJjFjf','.fjjjjjjf.','..ffffff..'],
 strawberry_compote:['...dddd...','..dWWWwd..','..dRaaRd..','..dRaaRd..','..dRaRRd..','..dRRRRd..','..drrrRd..','..dWWWWd..','..dddddd..'],
 braised_cabbage:['..gLGU...','.gLvvUiG.','dGLllUllbd','dLvGlGlLbd','.bWWWWWWb.','..bWWWWb..','...dddd...'],
 winter_broth:['...d....','..d....d.','.dWWWWhd.','dWeKlgWkbd','dWkWlKWwbd','.dWWWWWWbd','..bWWWWb..','...dddd...']
};
for(const [key,rows] of Object.entries(dishes)){const icon=canvas(16,16);icon.center(rows,0,Math.floor((16-rows.length)/2));icon.save('items/item_food_'+key+'.png');}
