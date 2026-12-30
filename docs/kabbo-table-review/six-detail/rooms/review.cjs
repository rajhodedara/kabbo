const fs=require('fs'),{chromium}=require('playwright'), rooms=require('./positions.json')
;(async()=>{
const browser=await chromium.launch()
try{
const page=await browser.newPage()
await page.route('http://preview.local/**',r=>r.fulfill({path:'.'+new URL(r.request().url()).pathname}))
await page.goto('http://preview.local/positions.json')
const files=await page.evaluate(async rooms=>{
const files={}
const sheet=document.createElement('canvas');sheet.width=1280;sheet.height=3080
const view=sheet.getContext('2d')
view.fillStyle='#0d151b';view.fillRect(0,0,1280,3080)
view.font='23px Georgia';view.fillStyle='#f4d9a9'
view.imageSmoothingQuality='high'
for(let w of [false,true]){
 const c=document.createElement('canvas');c.width=1200;c.height=1200;const ctx=c.getContext('2d')
 ctx.fillStyle='#0d151b';ctx.fillRect(0,0,1200,1200);ctx.fillStyle='#f4d9a9';ctx.font='18px Arial'
 for(let [name,items] of Object.entries(rooms)){
  if(name.includes('wide')!==w)continue
  const img=new Image();img.src='/finish/'+name+'.webp';await img.decode()
  const row=items.length-1
  const top=row*612
  if(w)view.fillText((row+2)+' players',32,top+36)
  view.drawImage(img,w?32:976,top+52,w?896:280,560)
  for(let [k,,[x,y],[a]] of items){
   const r=165/a
   ctx.drawImage(img,x-r,y-r,2*r,2*r,240*k,240*row,240,240)
  }
  if(row<3)ctx.fillText((row+2)+' players',28,240*row+118)
 }
 files[w?'desktop':'mobile']=c.toDataURL().split(',')[1]
}
files.layouts=sheet.toDataURL('image/jpeg',.96).split(',')[1];return files
},rooms)
for(const [k,v] of Object.entries(files))fs.writeFileSync(k+(k==='layouts'?'.jpg':'.png'),Buffer.from(v,'base64'))
}finally{await browser.close()}
})()

