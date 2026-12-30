const {chromium}=require('playwright'),fs=require('fs')
const rooms=require('./positions.json')
async function finish(name){
 const img=new Image();img.src='/output/'+name+'.webp';await img.decode()
 const canvas=document.createElement('canvas'),w=canvas.width=img.width,h=canvas.height=img.height
 const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0)
 const frame=ctx.getImageData(0,0,w,h),p=frame.data
 const wide=w>h,full=name==='salon-wide'||name.endsWith('-5')||name.endsWith('-6')
 // Follow the cool felt up and down from inside, ignoring isolated fibers.
 function boundary(step){
  const track=new Float64Array(w)
  for(let x=0;x<w;x++){
   let y=Math.round(h*.745),hits=0
   for(;y>0&&y<h;y+=step){
    const i=4*(x+y*w)
    if(p[i+2]-p[i]<3) hits++;else hits=0
    if(hits===4)break
   }
   track[x]=y-step*3
  }
  return track.map((_,x)=>{
   const a=Math.max(0,x-12),b=Math.min(w,x+13)
   let r=0
   for(let j=a;j<b;j++)r+=track[j]
   return r/(b-a)
  })
 }
 const top=boundary(-1),bottom=boundary(1)
 // Trace the outside of the rail, including the silhouettes resting on it.
 // Coordinates match the 1200px and 640px review crops, starting at y=180 and 240.
 const left=full
  ? 'M0 201 L19 186 Q56 179 86 164 L100 144 L124 135 L160 133 Q199 132 192 102 Q188 82 150 78 Q184 67 221 63'
  : 'M0 173 C56 115 129 75 221 61'
 const right=full
  ? 'Q966 67 982 70 Q976 104 1019 111 L1040 119 Q1060 153 1128 162 Q1167 185 1200 212'
  : 'Q1096 87 1200 188'
 const hand=name.endsWith('-3')||name.endsWith('-5')?' L643 35':' Q596 36 610 42 L640 41 L643 35'
 const elbow=name.endsWith('-2')?' L840 47':' Q803 64 822 59 L840 49'
 const widePath=left+' Q321 47 409 42 Q485 37 565 35'+hand+' Q737 36 803 43'+elbow+' Q900 54 951 65 '+right+' V750 H0Z'
 const portraitPaths=[
  'M0 119 Q84 81 186 70 Q270 66 328 64 L339 79 L379 75 L381 66 Q521 71 640 126',
  'M0 125 Q134 61 320 65 Q371 65 412 70 L419 78 L446 78 L451 73 Q564 88 640 128',
  'M0 132 Q132 56 319 57 L344 61 L379 61 Q429 66 463 72 L466 91 L495 96 L502 85 Q577 99 640 133',
  'M0 162 L44 144 L53 131 L101 114 L135 108 L145 97 Q226 78 333 77 L342 87 L360 85 L367 78 Q455 81 501 98 Q582 123 640 161',
  'M0 126 Q65 89 132 68 Q236 44 319 43 L330 51 L359 48 L365 44 L413 50 L418 56 L439 57 L444 51 Q481 55 510 65 L552 83 L601 115 L640 131'
 ]
 const mask=document.createElement('canvas')
 mask.width=w;mask.height=h
 const m=mask.getContext('2d')
 const scale=w/(wide?1200:640)
 m.scale(scale,scale);m.translate(0,wide?180:240)
 m.fill(new Path2D(wide?widePath:portraitPaths[Number(name.slice(-1))-2]+' V1280 H0Z'))
 const coverage=m.getImageData(0,0,w,h).data
 const sample=Array.from({length:41},(_,i)=>Math.round(top[Math.floor(i*(w-1)/40)]/h*1000))
 const clamp=x=>Math.max(0,Math.min(1,x))
 for(let x=0;x<w;x++){
  const X=x/w
  const slope=(top[Math.min(x+4,w-1)]-top[Math.max(0,x-4)])/8
  const normal=Math.hypot(1,slope)
  for(let y=Math.floor(scale*(wide?210:270));y<h;y++){
   const i=4*(x+y*w),r=p[i],g=p[i+1],b=p[i+2]
   const back=(top[x]-y)/normal,front=y-bottom[x],dist=Math.max(back,front)
   if(dist<0){
    const light=.65*g+.35*b
    p[i]=r*.64+light*.065
    p[i+1]=g*.45+light*.91
    p[i+2]=b*.60+g*.16
    continue
   }
   const near=front>=0
   const sleeve=wide&&full&&!near?clamp(Math.min((X-.112)*170,(.165-X)*180)):0
   const tint=coverage[i+3]/255
   const val=.2*r+.52*g+.28*b
   const spec=Math.max(0,val-44)
   const base=val*(near?.40:.64)
   const shine=near?spec*.75:spec*.44
   const black=[base+shine*1.04,base+shine,base*1.06+shine*.94]
   const gold=tint*(1-sleeve)*clamp(Math.min(dist+.5,(near?14:8)-dist))
   const glow=.74+.18*Math.cos(X*19)+.08*Math.sin(X*41)
   const metal=glow*(dist<(near?6:4)?1:dist<(near?10:6)?.37:.78)
   const trim=[216*metal+val*.25,161*metal+val*.22,77*metal+val*.16]
   for(let k=0;k<3;k++){
    const dark=p[i+k]*(1-tint)+black[k]*tint
    p[i+k]=dark*(1-gold)+trim[k]*gold
   }
  }
 }
 ctx.putImageData(frame,0,0)
 const prev=document.createElement('canvas');prev.width=wide?1200:640;prev.height=wide?750:1280
 const context=prev.getContext('2d');context.imageSmoothingQuality='high';context.drawImage(canvas,0,0,prev.width,prev.height)
 return {sample,preview:prev.toDataURL().split(',')[1],file:canvas.toDataURL('image/webp',.96).split(',')[1]}
}
;(async()=>{
const browser=await chromium.launch()
try{
const page=await browser.newPage()
await page.route('http://preview.local/**',r=>r.fulfill({path:'.'+new URL(r.request().url()).pathname}))
await page.goto('http://preview.local/positions.json')
fs.mkdirSync('finish',{recursive:true})
for(const name of process.argv.length>2?process.argv.slice(2):Object.keys(rooms)){
 const {sample,preview,file}=await page.evaluate(finish,name)
 console.log(name,sample.join(' '))
 fs.writeFileSync('finish/'+name+'.png',Buffer.from(preview,'base64'))
 fs.writeFileSync('finish/'+name+'.webp',Buffer.from(file,'base64'))
}
}finally{await browser.close()}
})()



