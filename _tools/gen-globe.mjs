// Карты планеты для главной: из открытых снимков в равновеликую проекцию с центром над Россией (57,5° с. ш., 62° в. д.).
//   npm i sharp shapefile d3-geo   (в отдельной папке, сайту эти пакеты не нужны)
//   OBLAKA=oblaka.png KOSMOS=kosmos.png node gen-globe.mjs <папка исходников> <куда> [ширина огней 3072] [ширина земли 2048]
// Исходники:
//   BlackMarble_2016_3km.jpg (сохранить как noch-3km.jpg): ночные огни и очертания суши. NASA Earth Observatory, Joshua Stevens, данные Suomi NPP VIIRS,
//     Miguel Román, NASA GSFC. Можно использовать свободно, с указанием источника. https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144898/BlackMarble_2016_3km.jpg
//   GRAY_HR_SR_OB.tif: рельеф суши и дна. Natural Earth, общественное достояние. https://naciscdn.org/naturalearth/10m/raster/GRAY_HR_SR_OB.zip
//   ne_50m_admin_0_countries: Natural Earth, общественное достояние. Только размытое пятно внимания над Россией, сама граница нигде не рисуется
//     https://naciscdn.org/naturalearth/50m/cultural/ne_50m_admin_0_countries.zip
//   oblaka.png и kosmos.png: облака и дымка Млечного Пути, нарисованы в Codex 01.01.2027. Географии, надписей и людей на них нет.
// Выход: globe-ogni (огни), globe-zemlya (рельеф), globe-nebo (R свечение огней, G облака), globe-kosmos; с -m лёгкие для телефона.
import sharp from 'sharp'; import fs from 'node:fs'; import shapefile from 'shapefile'; import {geoEquirectangular,geoPath} from 'd3-geo'
sharp.cache(false)
const [,,SRC,OUT,WL='3072',WG='2048']=process.argv, RAD=Math.PI/180
export const C={lat:57.5,lon:62}, EX={x0:-.86,x1:.86,y0:-.56,y1:.70}
const big={limitInputPixels:false}
const raw=async(f,w,h,ch)=>{let s=sharp(f,big);if(w)s=s.resize(w,h,{kernel:'lanczos3',fit:'fill'});if(ch)s=s.removeAlpha();const r=await s.raw().toBuffer({resolveWithObject:true});return{d:r.data,w:r.info.width,h:r.info.height,c:r.info.channels}}
// центр проекции: базис
const c=Math.cos,s=Math.sin,la=C.lat*RAD,lo=C.lon*RAD
const F=[c(la)*s(lo),s(la),c(la)*c(lo)], E=[c(lo),0,-s(lo)], N=[-s(la)*s(lo),c(la),-s(la)*c(lo)]
const geo=(x,y)=>{const r2=x*x+y*y,z=1-r2/2,k=Math.sqrt(Math.max(0,1-r2/4)),a=x*k,b=y*k;const v=[0,1,2].map(i=>E[i]*a+N[i]*b+F[i]*z);return[Math.asin(Math.max(-1,Math.min(1,v[1])))/RAD,Math.atan2(v[0],v[2])/RAD]}
const samp=(im,lat,lon,ch)=>{let x=(lon+180)/360*im.w-.5,y=(90-lat)/180*im.h-.5;const x0=Math.floor(x),y0=Math.max(0,Math.min(im.h-2,Math.floor(y))),fx=x-x0,fy=Math.max(0,Math.min(1,y-y0)),X=a=>((a%im.w)+im.w)%im.w,g=(a,b)=>im.d[(b*im.w+X(a))*im.c+ch];return (g(x0,y0)*(1-fx)+g(x0+1,y0)*fx)*(1-fy)+(g(x0,y0+1)*(1-fx)+g(x0+1,y0+1)*fx)*fy}
const ogni=await raw(SRC+'/noch-3km.jpg',0,0,true), relef=await raw(SRC+'/GRAY_HR_SR_OB.tif',13500,6750)
// Россия и соседние воды: мягкое пятно внимания, граница не рисуется
const W0=2700,H0=1350,gp=geoPath(geoEquirectangular().scale(W0/(2*Math.PI)).translate([W0/2,H0/2]))
const fc=await shapefile.read(SRC+'/ne_50m_admin_0_countries.shp',SRC+'/ne_50m_admin_0_countries.dbf',{encoding:'utf-8'})
const ru=fc.features.find(f=>f.properties.ADM0_A3==='RUS'), all=fc.features
const svg=(body)=>Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W0}" height="${H0}"><rect width="100%" height="100%" fill="#000"/>${body}</svg>`)
const mask=async(d,blur)=>{let q=sharp(svg(d)).greyscale();if(blur)q=q.blur(blur);const r=await q.raw().toBuffer({resolveWithObject:true});return{d:r.data,w:W0,h:H0,c:r.info.channels}}
const mRu=await mask(`<path fill="#fff" d="${gp(ru)}"/>`,24)
const put=async(f,W,fn,ss)=>{const H=Math.round(W*(EX.y1-EX.y0)/(EX.x1-EX.x0)),b=Buffer.alloc(W*H);for(let j=0;j<H;j++)for(let i=0;i<W;i++){let a=0;for(let q=0;q<ss;q++)for(let p=0;p<ss;p++){const x=EX.x0+(i+(p+.5)/ss)/W*(EX.x1-EX.x0),y=EX.y1-(j+(q+.5)/ss)/H*(EX.y1-EX.y0),g=geo(x,y);a+=fn(g[0],g[1],x,y)}b[j*W+i]=Math.max(0,Math.min(255,Math.round(a/ss/ss*255)))}await sharp(b,{raw:{width:W,height:H,channels:1}}).png().toFile(f);console.log(f,W,H);return{b,W,H}}
const ss=(a,b,x)=>{x=Math.max(0,Math.min(1,(x-a)/(b-a)));return x*x*(3-2*x)}
const okno=(lat,lon)=>ss(.10,.60,samp(mRu,lat,lon,0)/255)
const L=await put(OUT+'/ogni.png',+WL,(lat,lon)=>{const r=samp(ogni,lat,lon,0),b=samp(ogni,lat,lon,2);const v=ss(5,24,r-.6*b)*Math.pow(Math.max(0,Math.min(1,(r-26)/215)),.85);return v*(.24+.76*okno(lat,lon))},2)
const G=await put(OUT+'/zemlya.png',+WG,(lat,lon)=>{const t=samp(relef,lat,lon,0),b=samp(ogni,lat,lon,2)-samp(ogni,lat,lon,0)*.35,o=okno(lat,lon)
  const sea=t<126?1-ss(112,126,t):0, al=Math.max(0,Math.min(1,(b-8)/85))
  const land=.5+(t-156)/255*1.7+ (al-.3)*.16, water=.10+(t-60)/255*.62
  const l=Math.max(.36,Math.min(1,.37+(land-.30)*(.36+.64*o)))
  return l*(1-sea)+Math.max(.02,Math.min(.3,water))*sea},2)
// ---------- сводим в файлы сайта ----------
// свечение: размытые огни (канал R), облака (канал G). Облака нарисованы в Codex, на них нет географии
const blur1=(a,w,h,sg)=>{const r=Math.ceil(sg*3),k=[];let t=0;for(let i=-r;i<=r;i++){const v=Math.exp(-i*i/2/sg/sg);k.push(v);t+=v}const go=(s,w,h,dx)=>{const o=new Float32Array(s.length);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let v=0;for(let i=-r;i<=r;i++){const X=dx?Math.max(0,Math.min(w-1,x+i)):x,Y=dx?y:Math.max(0,Math.min(h-1,y+i));v+=s[Y*w+X]*k[i+r]}o[y*w+x]=v/t}return o};return go(go(a,w,h,1),w,h,0)}
const KOD=process.env.OBLAKA, AW=1024, AH=Math.round(AW*(EX.y1-EX.y0)/(EX.x1-EX.x0))
{ const s=await sharp(OUT+'/ogni.png').resize(AW,AH,{kernel:'cubic',fit:'fill'}).greyscale().raw().toBuffer(),f=Float32Array.from(s,v=>v/255),a=blur1(f,AW,AH,2.6),b=blur1(f,AW,AH,13)
  const cm=await sharp(KOD).metadata(),cw=Math.round(cm.height*AW/AH),cl=await sharp(KOD).greyscale().extract({left:Math.min(cm.width-cw,90),top:0,width:cw,height:cm.height}).resize(AW,AH,{fit:'fill'}).raw().toBuffer()
  const o=Buffer.alloc(AW*AH*3);for(let i=0;i<AW*AH;i++){o[i*3]=Math.min(255,Math.round(255*Math.pow(Math.min(1,a[i]*1.5+b[i]*3.2),.6)));o[i*3+1]=Math.max(0,cl[i]-6);o[i*3+2]=0}
  await sharp(o,{raw:{width:AW,height:AH,channels:3}}).png().toFile(OUT+'/nebo.png') }
const w=(f,W,q,to)=>sharp(OUT+'/'+f+'.png').resize(W).webp({quality:q,effort:6,smartSubsample:true}).toFile(OUT+'/'+to+'.webp').then(i=>console.log(to,i.width,i.height,Math.round(i.size/1024)+' КБ'))
await w('ogni',3072,58,'globe-ogni');await w('ogni',1792,58,'globe-ogni-m');await w('zemlya',2048,50,'globe-zemlya');await w('zemlya',1024,55,'globe-zemlya-m');await w('nebo',1024,58,'globe-nebo');await w('nebo',640,58,'globe-nebo-m')
const K=process.env.KOSMOS,km=await sharp(K).metadata()
// Млечный путь ставим в левый верхний угол: справа рассвет
await sharp(await sharp(K).flop().extract({left:0,top:0,width:km.width,height:Math.round(km.height*.62)}).resize(720).median(13).blur(7).png().toBuffer()).resize(640).linear(3,0).webp({quality:90,effort:6}).toFile(OUT+'/globe-kosmos.webp').then(i=>console.log('kosmos',i.width,i.height,Math.round(i.size/1024)+' КБ'))
