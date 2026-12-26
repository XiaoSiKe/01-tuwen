const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {browserEngine}=require('../skills/01-tuwen/scripts/render.cjs');

let browser,page;
before(async()=>{
  const chromium=browserEngine();
  browser=await chromium.launch({channel:'chrome'}).catch(()=>chromium.launch());
  page=await browser.newPage({offline:true});
  const html=path.resolve(__dirname,'../skills/01-tuwen/assets/零一图文.html');
  await page.goto(pathToFileURL(html).href);
  await page.waitForFunction(()=>ready);
});
after(async()=>browser?.close());

async function check(source,ratio='3x4',keep=false){
  const result=await page.evaluate(async({source,ratio,keep})=>{
    copy.value=source;
    format.value=ratio;
    $('#single').checked=!keep;
    update();
    const lines=pages.flat(),preview=c.getContext('2d');
    const previewBottom=inkBottom(preview,Math.floor(c.height*.9));
    const metrics=[];
    for(let i=0;i<pages.length;i++){
      const stats={};
      const image=await createImageBitmap(await png4k(i,stats));
      // Read back the actual PNG, including its entire safety margin.
      const canvas=document.createElement('canvas');
      canvas.width=image.width;canvas.height=160;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,160-image.height);
      const pixels=ctx.getImageData(0,0,image.width,160).data;
      let p=pixels.length-4;
      while(p>=0 && !(pixels[p]||pixels[p+1]||pixels[p+2]))p-=4;
      metrics.push({...stats,lines:pages[i].length,width:image.width,height:image.height,
        margin:159-Math.floor(p/(4*image.width))});
      image.close();
    }
    return {
      text:lines.map(l=>l.row.join('')).join(''),
      paragraphs:lines.filter(l=>l.last).length,
      rows:lines.map(l=>l.row.join('')),
      previewMargin:c.height-previewBottom,previewHeight:c.height,
      inBounds:lines.every(l=>l.row.length<=28 &&
        l.row.reduce((n,ch)=>n+width(ch)*l.size,0)<=columnWidth+.01),
      metrics
    };
  },{source,ratio,keep});
  assert.equal(result.text,source.trim().replaceAll('\n',''));
  assert.equal(result.previewMargin,Math.ceil(result.previewHeight*.04));
  assert(result.inBounds);
  for(const pg of result.metrics){
    assert.equal(pg.height,3840);
    assert.equal(pg.width,ratio==='3x4'?2880:2160);
    assert.equal(pg.margin,154);
    assert.equal(pg.fontSize,result.metrics[0].fontSize);
    if(pg.lines>1)assert(pg.lineStep>pg.fontSize && pg.paragraphStep>pg.lineStep);
  }
  return result;
}

const paragraph='在窗前摆一张小桌子，放一盏灯。今晚你最想写下什么？';
for(const ratio of ['3x4','9x16']){
  test(ratio+' · short, medium and multi-page text use different type sizes',async()=>{
    const short=await check(paragraph,ratio);
    const medium=await check(Array(6).fill(paragraph).join('\n\n'),ratio);
    const long=await check(paragraph.repeat(56),ratio);
    assert.equal(short.metrics.length,1);
    assert.equal(medium.metrics.length,1);
    assert(long.metrics.length>1);
    assert(short.metrics[0].fontSize>medium.metrics[0].fontSize);
    assert(medium.metrics[0].fontSize>long.metrics[0].fontSize);
    assert(short.metrics[0].lineStep>medium.metrics[0].lineStep);
    const counts=long.metrics.map(p=>p.lines);
    assert(Math.max(...counts)-Math.min(...counts)<=1);
  });
}
test('paragraph merging is optional and does not change the text',async()=>{
  const source=Array(24).fill('这是一小段话。').join('\n\n');
  const keep=await check(source,'3x4',true),automatic=await check(source);
  assert.equal(keep.paragraphs,24);
  assert(keep.metrics.length>1);
  assert.equal(automatic.metrics.length,1);
  assert(automatic.paragraphs<24);
});
test('word boundaries, punctuation, single line and emoji',async()=>{
  const mixed=await check('今年的第一天，\n我在写代码。\n\n今天的计划是完成 100 个小测试。\n\nEverything is ready 👩🏽‍💻');
  assert(mixed.rows.some(s=>s.includes('👩🏽‍💻')));
  assert(mixed.rows.some(s=>s.includes('100')));
  assert(!mixed.rows.some(s=>/^[。？！、，]/.test(s)));
  assert.deepEqual((await check('好。')).rows,['好。']);
  await check('今天，把想写的事情写下来。\n\nHappy','9x16');
});
test('short last rows keep their exact margin after rasterization',async()=>{
  for(const ratio of ['3x4','9x16']){
    for(const source of ['明天见！','👋🏻','🤝🏽🤝🏽🤝🏽','早安。🌅'])await check(source,ratio);
  }
});
test('clearing the text disables export and leaves the template usable',async()=>{
  await page.locator('#copy').fill('');
  assert(await page.locator('#download').isDisabled());
  await page.locator('#restore').click();
  assert(await page.locator('#download').isEnabled());
});
