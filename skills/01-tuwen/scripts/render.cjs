#!/usr/bin/env node
// Same renderer and page breaks as the offline editor. Reads UTF-8 from file or stdin.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {pathToFileURL} = require('node:url');
const {parseArgs} = require('node:util');
const {text:readText} = require('node:stream/consumers');

function browserEngine() {
  const runtime = path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
  for (const name of ['playwright',runtime]) {
    try { return require(name).chromium; }
    catch (err) { if (err.code !== 'MODULE_NOT_FOUND') throw err; }
  }
  throw new Error('找不到本机 Playwright。可直接用浏览器打开 assets/零一图文.html。');
}

async function main() {
  const {values:opt} = parseArgs({options:{
    input:{type:'string'}, out:{type:'string'}, ratio:{type:'string',default:'compact'},
    date:{type:'string'}, 'keep-paragraphs':{type:'boolean'}, 'keep-lines':{type:'boolean'}, help:{type:'boolean'}
  }});
  if(opt.help){
    console.log('node scripts/render.cjs --input 文案.txt --out 成图 [--ratio compact|3x4|9x16] [--date YYYY-MM-DD] [--keep-paragraphs] [--keep-lines]\n默认紧凑版，固定字号和行距，高度随正文变化，底部留 4%。3x4 和 9x16 为固定画幅满版。省略 --input 时从标准输入读取。\n--keep-paragraphs 保留分段。--keep-lines 同时保留段内换行，超宽行仍自动折行。');
    return;
  }
  if(!opt.out || !['compact','3x4','9x16'].includes(opt.ratio)) throw Error('请指定 --out 输出目录，版式可选 compact、3x4 或 9x16。');
  if(!opt.input && process.stdin.isTTY)throw Error('请提供 --input 文案.txt 或通过标准输入传入文案。');
  const input=opt.input?fs.readFileSync(opt.input,'utf8'):await readText(process.stdin);
  const source=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
  if(!source) throw Error('正文为空，未生成图片。');
  const out=path.resolve(opt.out);
  const chromium=browserEngine();
  const browser=await chromium.launch({channel:'chrome',headless:true}).catch(()=>chromium.launch({headless:true}));
  const stage=fs.mkdtempSync(path.join(os.tmpdir(),'01-tuwen-'));
  try {
    const page=await browser.newPage({offline:true});
    const html=path.resolve(__dirname,'../assets/零一图文.html');
    await page.goto(pathToFileURL(html).href);
    await page.waitForFunction(()=>ready, null, {timeout:10000});
    const meta=await page.evaluate(({source,opt})=>{
      copy.value=source;
      $('#single').checked=!opt['keep-paragraphs'];
      format.value=opt.ratio;
      if(opt.date){
        date.value=opt.date;
        if(date.value!==opt.date)throw Error('日期请使用有效的 YYYY-MM-DD。');
        autoDate=false;
      }
      pages=layout(Boolean(opt['keep-lines']));
      render();
      autoDate=false;
      const lines=pages.flat();
      if(lines.map(r=>r.row.join('')).join('')!==paragraphs(source).join('') ||
         pages.some(pg=>!pg.length || pg.some((r,i)=>i && r.y<=pg[i-1].y)) ||
         lines.some(r=>!r.row.length || r.row.length>maxChars || r.y+r.size>bodyArea().height+.01 ||
            r.row.reduce((sum,ch)=>sum+width(ch,r.lead)*r.size,0)>columnWidth+.01)){
        throw Error('正文或版面核对失败，已停止导出。');
      }
      const lineCounts=pages.map(pg=>pg.length);
      const coverage=pages.map(pg=>Math.round(100*(pg.at(-1).y+pg.at(-1).size)/bodyArea().height));
      return {lineCounts,coverage,paragraphCount:lines.filter(r=>r.last).length,
              pageSpacing:[],date:date.value,time:$('#clock').value,width:exportWidth(),ratio:format.value,
              files:pages.map((_,i)=>pageName(i))};
    },{source,opt});
    const targets=meta.files.map(name=>path.join(out,name));
    if(targets.some(f=>fs.existsSync(f)))throw Error('已有同名图片，请改用新的 --out 目录。');
    for(const [i,name] of meta.files.entries()){
      const {data,stats}=await page.evaluate(async i=>{
        const stats={};
        const blob=await png4k(i,stats);
        return await new Promise((resolve,reject)=>{
          const r=new FileReader();
          r.onload=()=>resolve({data:r.result.split(',')[1],stats});
          r.onerror=reject;r.readAsDataURL(blob);
        });
      },i);
      meta.pageSpacing.push(stats);
      const buf=Buffer.from(data,'base64');
      if(buf.toString('ascii',1,4)!=='PNG'||buf.readUInt32BE(16)!==meta.width||buf.readUInt32BE(20)!==stats.height ||
         stats.height>3840 || stats.bottomPixels!==Math.ceil(stats.height*.04))
        throw Error('PNG 尺寸异常');
      fs.writeFileSync(path.join(stage,name),buf);
    }
    fs.mkdirSync(out,{recursive:true});
    meta.files.forEach((name,i)=>fs.copyFileSync(path.join(stage,name),targets[i],fs.constants.COPYFILE_EXCL));
    const heights=meta.pageSpacing.map(pg=>pg.height);
    const height=heights.every(h=>h===heights[0])?heights[0]:null;
    console.log(JSON.stringify({...meta,height,heights,spacing:meta.pageSpacing[0],files:targets},null,2));
  } finally {
    fs.rmSync(stage,{recursive:true,force:true});
    await browser.close();
  }
}
module.exports={browserEngine};
if(require.main===module)main().catch(err=>{console.error(err.message);process.exitCode=1});
