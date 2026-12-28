const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const os=require('node:os');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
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

async function check(source,ratio='compact',keep=false){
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
        baselines:pages[i].map((r,j,pg)=>j?[r.y-pg[j-1].y,pg[j-1].last]:[r.y,null]),
        margin:159-Math.floor(p/(4*image.width))});
      image.close();
    }
    return {
      text:lines.map(l=>l.row.join('')).join(''),
      paragraphs:lines.filter(l=>l.last).length,
      rows:lines.map(l=>l.row.join('')),
      previewMargin:c.height-previewBottom,previewHeight:c.height,
      inBounds:lines.every(l=>l.row.length<=28 &&
        l.row.reduce((n,ch)=>n+width(ch,l.lead)*l.size,0)<=columnWidth+.01),
      metrics
    };
  },{source,ratio,keep});
  assert.equal(result.text,source.trim().replaceAll('\n',''));
  assert.equal(result.previewMargin,Math.ceil(result.previewHeight*.04));
  assert(result.inBounds);
  for(const pg of result.metrics){
    assert.equal(pg.width,ratio==='9x16'?2160:2880);
    assert.equal(pg.margin,Math.ceil(pg.height*.04));
    assert.equal(pg.bottomPixels,pg.margin);
    if(ratio==='compact'){
      assert(pg.height<=3840);
      assert(Math.abs(pg.fontSize-30.9*(1206/1156))<1e-6);
      assert.equal(pg.lineStep,40*(1206/1156));
      assert.equal(pg.paragraphStep,64*(1206/1156));
      assert.equal(pg.baselines[0][0],0);
      for(const [dy,paragraph] of pg.baselines.slice(1))
        assert(Math.abs(dy-(paragraph?pg.paragraphStep:pg.lineStep))<.0001);
    }else assert.equal(pg.height,3840);
    assert.equal(pg.fontSize,result.metrics[0].fontSize);
    if(pg.lines>1)assert(pg.lineStep>pg.fontSize && pg.paragraphStep>pg.lineStep);
  }
  return result;
}

const paragraph='在窗前摆一张小桌子，放一盏灯。今晚你最想写下什么？';
test('the editor starts in compact mode and only the canvas height changes',async()=>{
  assert.equal(await page.locator('#format').inputValue(),'compact');
  const short=await check('好。');
  const medium=await check(Array(6).fill(paragraph).join('\n\n'));
  assert(short.metrics[0].height<medium.metrics[0].height);
  assert(medium.metrics[0].height<3840);
  const long=await check(paragraph.repeat(67));
  assert(long.metrics.length>1);
  assert.equal(await page.locator('#count').textContent(),'1 / '+long.metrics.length+'　·　2880 × '+long.metrics[0].height);
  await page.locator('#next').click();
  const second=await page.evaluate(()=>[c.height,c.height-inkBottom(g,Math.floor(c.height*.9))]);
  assert.equal(second[1],Math.ceil(second[0]*.04));
});
test('compact PNG has the same printed glyphs and spacing across lengths',async()=>{
  const result=await page.evaluate(async()=>{
    format.value='compact';
    const glyph='国',row=glyph.repeat(24);
    async function bands(source){
      copy.value=source;update();
      const img=await createImageBitmap(await png4k(0,{}));
      const canvas=document.createElement('canvas');
      canvas.width=2880;canvas.height=img.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);img.close();
      const pixels=ctx.getImageData(170,500,95,canvas.height-500).data;
      const bands=[];
      let printing=false;
      for(let y=0;y<canvas.height-500;y++){
        let ink=false;
        for(let x=0;x<95;x++)if(pixels[(y*95+x)*4]>64){ink=true;break}
        if(ink && !printing)bands.push([y,y]);
        if(ink)bands.at(-1)[1]=y;
        printing=ink;
      }
      return bands;
    }
    return [await bands(glyph),await bands(row+row+'\n\n'+glyph.repeat(28)+glyph.repeat(28))];
  });
  const [single,group]=result;
  assert.equal(single.length,1);
  assert.equal(group.length,4);
  assert.deepEqual(single[0],group[0]);
  assert(group[0][1]-group[0][0]>group[2][1]-group[2][0]);
  for(const index of [1,3])
    assert(Math.abs(group[index][0]-group[index-1][0]-40*2880/1156)<=1);
  // Different font sizes have different descenders at the paragraph boundary.
  assert(Math.abs(group[2][1]-group[1][1]-64*2880/1156)<=3);
});
test('the complete opening sentence alone is larger and bold in every format',async()=>{
  const lead='「真正理解客户的需求，为什么要先理解他在具体处境中做过的取舍？」';
  for(const ratio of ['compact','3x4','9x16']){
    const source=lead+'第二句仍在同一段。\n\n'+paragraph.repeat(45);
    const {metrics}=await check(source,ratio);
    assert(metrics.length>1);
    assert(metrics[0].leadLines>1);
    assert.equal(metrics[0].leadWeight,600);
    assert.equal(metrics[0].leadFontSize,metrics[0].fontSize*1.15);
    assert(metrics.slice(1).every(m=>!m.leadLines));
    const result=await page.evaluate(()=>({
      title:pages.flat().filter(r=>r.lead).map(r=>r.row.join('')).join(''),
      fonts:pages.flat().every(r=>typeFont(r).startsWith(r.lead?'600 ':'400 '))
    }));
    assert.equal(result.title,lead);
    assert(result.fonts);
  }
});
test('sentence detection handles unpunctuated leads, quotes, decimals and optional paragraph merges',async()=>{
  const texts=['独立标题\n\n第一段。','首句！「正文」','比例是 3.14。接下来。','你好。🌅','第一句。\n\n'+'第二段。\n\n'.repeat(30)];
  const leads=await page.evaluate(texts=>texts.map(s=>{
    format.value='compact';copy.value=s;$('#single').checked=true;update();
    return pages.flat().filter(l=>l.lead).map(l=>l.row.join('')).join('');
  }),texts);
  assert.deepEqual(leads,['独立标题','首句！','比例是 3.14。','你好。🌅','第一句。']);
});
test('CLI reads a pipe through EOF and reports the actual heights of compact pages',async t=>{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'01-tuwen-cli-'));
  t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  const script=path.resolve(__dirname,'../skills/01-tuwen/scripts/render.cjs');
  const run=promisify(execFile)(process.execPath,[script,'--out',out,'--keep-paragraphs']);
  run.child.stdin.write('开头。\n\n');
  run.child.stdin.end(Array(42).fill('下一段。').join('\n\n'));
  const meta=JSON.parse((await run).stdout);
  assert.equal(meta.ratio,'compact');
  assert.equal(meta.paragraphCount,43);
  assert(meta.files.length>1);
  assert(new Set(meta.heights).size>1);
  for(const [i,file] of meta.files.entries()){
    const png=fs.readFileSync(file);
    assert.equal(png.readUInt32BE(16),2880);
    assert.equal(png.readUInt32BE(20),meta.heights[i]);
    assert.equal(meta.pageSpacing[i].bottomPixels,Math.ceil(meta.heights[i]*.04));
  }
});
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
  const keep=await check(source,'compact',true),automatic=await check(source);
  assert.equal(keep.paragraphs,24);
  assert(keep.metrics.length>1);
  assert.equal(automatic.metrics.length,1);
  assert(automatic.paragraphs<24);
});
test('compact layout aligns parallel clauses and keeps complete phrases on one line',async()=>{
  const parallel=['两种想法都很真实。','一个是此刻还想继续的我，','一个是想早点休息的我。'];
  const thought=['先看看，我们之前做过哪些具体的选择，','再想想今后还想接触到什么，','试着找到自己真正愿意花时间的事情，','最后决定今天从哪里开始。'];
  const ending=['如果可以重来，你还会这样做吗？','我想我会的。'];
  const text=[parallel.join(''),thought.join(''),...ending].join('\n\n');
  const result=await check(text);
  assert.deepEqual(result.rows,[...parallel,...thought,...ending]);
  assert.equal(result.paragraphs,4);
  assert.deepEqual(result.metrics[0].baselines.slice(1).map(b=>b[1]),[false,false,true,false,false,false,true,true]);
  const nearlyFull=await check([parallel.join(''),paragraph.repeat(2),...Array(17).fill(paragraph)].join('\n\n'),'compact',true);
  assert.equal(nearlyFull.metrics.length,1);
  assert.equal(nearlyFull.paragraphs,19);
});
test('intentional line breaks stay inside paragraphs when exporting through the CLI',async t=>{
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'01-tuwen-breaks-'));
  t.after(()=>fs.rmSync(out,{recursive:true,force:true}));
  const source='今晚，\n只想读一页。\n\n明天呢？\n明天再说。';
  assert.equal((await check(source)).rows.length,2);
  const script=path.resolve(__dirname,'../skills/01-tuwen/scripts/render.cjs');
  const run=promisify(execFile)(process.execPath,[script,'--out',out,'--keep-lines']);
  run.child.stdin.end(source);
  const meta=JSON.parse((await run).stdout);
  assert.deepEqual(meta.lineCounts,[4]);
  assert.equal(meta.spacing.leadLines,2);
  assert.equal(meta.spacing.leadFontSize,meta.spacing.fontSize*1.15);
  assert.equal(meta.paragraphCount,2);
  assert.equal(meta.spacing.bottomPixels,Math.ceil(meta.height*.04));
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
  for(const ratio of ['compact','3x4','9x16']){
    for(const source of ['明天见！','👋🏻','🤝🏽🤝🏽🤝🏽','早安。🌅'])await check(source,ratio);
  }
});
test('clearing the text disables export and leaves the template usable',async()=>{
  await page.locator('#copy').fill('');
  assert(await page.locator('#download').isDisabled());
  await page.locator('#restore').click();
  assert(await page.locator('#download').isEnabled());
});
