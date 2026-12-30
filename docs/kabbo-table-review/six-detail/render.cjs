const {chromium}=require('playwright'),fs=require('fs');
(async()=>{
const browser=await chromium.launch()
try{
const page=await browser.newPage()
await page.goto(require('url').pathToFileURL(process.cwd()+'/before.webp').href)
const result=await page.evaluate(async([before,materials])=>{
const W=3840,H=2400
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c.getContext('2d',{willReadFrequently:true})}
const img=new Image(),tex=new Image()
img.src=before;tex.src=materials
await Promise.all([img.decode(),tex.decode()])
const base=canvas(W,H),out=canvas(W,H),map=canvas(1254,1254)
base.drawImage(img,0,0);map.drawImage(tex,0,0)
let raw=base.getImageData(0,0,W,H),dst=base.getImageData(0,0,W,H),src=raw.data,d=dst.data
let t=map.getImageData(0,0,1254,1254).data
const masks=canvas(W,H)
masks.scale(W/1586,H/992)
function patch(color,path){masks.fillStyle=color;masks.fill(new Path2D(path))}
patch('#f00','M0 635 Q55 470 250 380 C460 288 1115 300 1290 380 Q1530 475 1586 650 L1586 878 C1390 951 180 951 0 878Z')
patch('#0f0','M280 291 L291 203 L367 173 L399 285Z M522 240 L539 285 L497 286Z M663 275 L698 196 L727 185 L747 230 L722 275Z M825 176 L864 182 L910 210 L926 280 L849 281Z M1158 305 L1209 213 L1254 224 L1272 310Z M1493 236 L1586 288 L1586 486 L1427 417 L1434 358 L1481 339Z M1299 352 L1345 301 L1382 333 L1355 370Z M8 377 L63 327 L124 374 L90 441 L20 473Z')
patch('#00f','M0 900 C210 963 1390 963 1586 900 V992 H0Z')
patch('#fff','M286 0 H448 V76 H381 L374 147 H286Z M470 0 H645 V202 H536 L493 173 L493 97 L470 80Z M666 0 H852 V154 H831 L814 82 L715 76 L705 159 H666Z M872 0 H1120 V90 L1083 123 V196 H911 L872 163Z M1141 0 H1303 V202 H1237 L1230 107 L1192 80 H1141Z')
const m=masks.getImageData(0,0,W,H).data
const faces=[[70,175,235,350],[377,79,486,221],[710,75,826,216],[1093,90,1228,205],[1312,130,1490,322]]
const soft=canvas(W,H);soft.filter="blur(12px)";soft.drawImage(masks.canvas,0,0);const alpha=soft.getImageData(0,0,W,H).data;let changes=0,faceChanges=0
function mirror(n){return Math.abs((n%600)-300)*2+10}
for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
 const i=(y*W+x)*4,X=x*1586/W,Y=y*992/H
 if(!m[i+3] || (Y<365 && faces.some(([l,u,r,b])=>X>l-4 && X<r+4 && Y>u-4 && Y<b+4)))continue
 const glass=m[i]&&m[i+1],cloth=!glass&&m[i+1],wood=!glass&&m[i+2]
 const j=((mirror(y)+(wood||glass?627:0))*1254+mirror(x)+(cloth||glass?627:0))*4+1
 const detail=t[j]-(t[j-16]+t[j+16]+t[j-20064]+t[j+20064])/4
 const edge=src[i+1]-(src[i-7]+src[i+9]+src[i+1-W*8]+src[i+1+W*8])/4
 const fade=Math.max(0,2*alpha[i+3]/255-1)
 const value=(detail*(glass?.29:cloth?.22:wood?.27:.33)+Math.min(15,Math.max(-15,edge*.65)))*fade
 for(let k=0;k<3;k++)d[i+k]+=value
 if(d[i+1]!==src[i+1])changes++
}
for(const [l,u,r,b] of faces)for(let y=Math.floor(u*H/992);y<b*H/992;y++)for(let x=Math.floor(l*W/1586);x<r*W/1586;x++){
 const i=(y*W+x)*4
 if([0,1,2].some(k=>src[i+k]!==d[i+k]))faceChanges++
}
out.putImageData(dst,0,0)
const png=c=>c.canvas.toDataURL().split(',')[1]
const files={after:png(out)}
for(const z of [1,2,4]){
 const c=canvas(1208,716)
 c.fillStyle='#0d151b';c.fillRect(0,0,1208,716)
 c.fillStyle='#f4d9a9';c.font='bold 18px Arial'
 for(const k of [0,1]){
 const x=k*608
 c.fillText((k?'AFTER':'BEFORE')+'    /    '+z*100+'%',x+12,28)
 for(const [row,cx,cy,h] of [[0,819,131,352],[1,Math.min(1511,1586-125/z),373,152],[2,780,962,144]]){
 c.drawImage((k?out:base).canvas,Math.round(cx*W/1586)-300/z,Math.round(cy*H/992)-h/2/z,600/z,h/z,x,[44,404,564][row],600,h)
 }
 }
 files['zoom-'+z*100]=png(c)
}
return {files,changes,faceChanges}
},['before.webp','materials.png'].map(f=>'data:image/'+f.split('.')[1]+';base64,'+fs.readFileSync(f).toString('base64')))
console.log(result.changes,result.faceChanges)
if(result.faceChanges)throw Error('Face pixels changed')
for(const [key,data] of Object.entries(result.files))fs.writeFileSync(key+'.png',Buffer.from(data,'base64'))
}finally{await browser.close()}
})()




