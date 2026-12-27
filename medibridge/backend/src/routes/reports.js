const r=require('express').Router(),multer=require('multer'),crypto=require('crypto'),path=require('path'),fs=require('fs');
const db=require('../config/db'),auth=require('../middleware/auth'),{aiLimiter}=require('../middleware/limits'),{canon}=require('../services/names'),{buildPdf}=require('../services/pdf');
const{extractText,parseResults,flag}=require('../services/extract'),grade=require('../services/grade'),rag=require('../services/rag'),llm=require('../services/llm');
const OK={'application/pdf':'.pdf','image/png':'.png','image/jpeg':'.jpg'};
const upload=multer({storage:multer.diskStorage({destination:path.join(__dirname,'../../uploads'),filename:(q,f,cb)=>cb(null,crypto.randomBytes(16).toString('hex')+(OK[f.mimetype]||''))}),
  limits:{fileSize:10*1024*1024},fileFilter:(q,f,cb)=>OK[f.mimetype]?cb(null,true):cb(Object.assign(new Error('Only PDF, PNG or JPG files are allowed'),{status:400}))});

async function gen(system,user,max=900){
  const raw=await llm.chat([{role:'system',content:system},{role:'user',content:user}],max);
  const m=raw.match(/\{[\s\S]*\}/);
  try{return JSON.parse(m[0]);}catch{throw new Error('The AI reply could not be read. Please try again.');}
}
const LANG={en:'',te:'Telugu',hi:'Hindi'};
const arr=a=>(Array.isArray(a)?a:[]).map(x=>String(x)).filter(Boolean).slice(0,6);
const trendOf=(a,b)=>{const ga=a.gap||0,gb=b.gap||0;return ga===0&&gb===0?'normal in both':Math.abs(gb-ga)<0.05?'about the same':gb<ga?'moved closer to the expected range':'moved further from the expected range';};
const LEVELS={normal:'normal',mild:'mild concern',moderate:'moderate concern',serious:'serious concern',unknown:'no range'};
const line=t=>`${t.test_name}: ${t.value} ${t.unit} (expected ${t.ref_low}-${t.ref_high}) LEVEL: ${LEVELS[t.level]} DIRECTION: ${t.direction}`;
r.use(auth);
const own=async(req,res)=>{const[[rep]]=await db.query('SELECT * FROM reports WHERE id=? AND user_id=?',[req.params.id,req.user.id]);if(!rep)res.status(404).json({error:'Report not found'});return rep;};
const results=async id=>(await db.query('SELECT * FROM test_results WHERE report_id=?',[id]))[0].map(x=>{const v={value:+x.value,ref_low:x.ref_low==null?null:+x.ref_low,ref_high:x.ref_high==null?null:+x.ref_high};const c=canon(x.test_name);return{test_name:c.name,key:c.key,unit:x.unit,...v,status:flag(v),...grade(v)};});

r.get('/',async(req,res,next)=>{try{res.json((await db.query('SELECT id,title,report_date,verified,created_at FROM reports WHERE user_id=? ORDER BY COALESCE(report_date,created_at) DESC',[req.user.id]))[0]);}catch(e){next(e)}});

r.post('/upload',aiLimiter,upload.single('file'),async(req,res,next)=>{try{
  if(!req.file)return res.status(400).json({error:'Choose a file to upload'});
  let text;try{text=await extractText(req.file.path,req.file.mimetype);}catch(e){fs.unlink(req.file.path,()=>{});throw e;}
  const[x]=await db.query('INSERT INTO reports(user_id,title,report_date,file_path,raw_text) VALUES(?,?,?,?,?)',[req.user.id,(req.body.title||req.file.originalname).slice(0,200),req.body.report_date||null,req.file.path,text]);
  res.json({reportId:x.insertId,results:parseResults(text)});
}catch(e){next(e)}});

r.get('/compare',async(req,res,next)=>{try{
  const out=[];
  for(const id of [+req.query.a,+req.query.b]){const[[rep]]=await db.query('SELECT id,title,report_date FROM reports WHERE id=? AND user_id=?',[id,req.user.id]);if(!rep)return res.status(404).json({error:'Report not found'});out.push({...rep,results:await results(id)});}
  const names=[...new Set(out.flatMap(o=>o.results.map(t=>t.test_name.toLowerCase())))];
  const g=(o,n)=>o.results.find(t=>t.test_name.toLowerCase()===n);
  res.json({reports:out,rows:names.map(n=>({test:n,a:g(out[0],n)?.value??null,b:g(out[1],n)?.value??null,unit:(g(out[0],n)||g(out[1],n)).unit}))});
}catch(e){next(e)}});

r.get('/tests',async(req,res,next)=>{try{
  const[rows]=await db.query('SELECT t.test_name FROM test_results t JOIN reports r ON r.id=t.report_id WHERE r.user_id=?',[req.user.id]);
  const m=new Map();
  rows.forEach(x=>{const c=canon(x.test_name),e=m.get(c.key)||{key:c.key,name:c.name,count:0};e.count++;m.set(c.key,e);});
  res.json([...m.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name)));
}catch(e){next(e)}});

r.get('/trend',async(req,res,next)=>{try{
  const key=String(req.query.key||'').toLowerCase();
  const[rows]=await db.query('SELECT t.test_name,t.value,t.unit,t.ref_low,t.ref_high,r.id AS report_id,r.title,COALESCE(r.report_date,substr(r.created_at,1,10)) AS d FROM test_results t JOIN reports r ON r.id=t.report_id WHERE r.user_id=? ORDER BY d,r.id',[req.user.id]);
  const mine=rows.filter(x=>canon(x.test_name).key===key);
  if(!mine.length)return res.status(404).json({error:'No results found for that test'});
  res.json({name:canon(mine[0].test_name).name,points:mine.map(x=>{const v={value:+x.value,ref_low:x.ref_low==null?null:+x.ref_low,ref_high:x.ref_high==null?null:+x.ref_high};return{report_id:x.report_id,title:x.title,date:x.d,unit:x.unit,...v,...grade(v)};})});
}catch(e){next(e)}});

r.get('/:id/pdf',async(req,res,next)=>{try{
  const rep=await own(req,res);if(!rep)return;
  let ex=null;try{const j=JSON.parse(rep.explanation||'');if(j&&j.contains!==undefined&&(!j.lang||j.lang==='en'))ex=j;}catch{}
  res.setHeader('Content-Type','application/pdf');
  res.setHeader('Content-Disposition',`attachment; filename="MediBridge-${String(rep.title).replace(/[^A-Za-z0-9]+/g,'-').slice(0,40)||'report'}.pdf"`);
  buildPdf(res,{who:req.user.name,title:rep.title,date:(rep.report_date||'').slice(0,10),ex,rows:await results(rep.id)});
}catch(e){next(e)}});

r.get('/:id',async(req,res,next)=>{try{const rep=await own(req,res);if(!rep)return;res.json({id:rep.id,title:rep.title,report_date:rep.report_date,verified:!!rep.verified,explanation:rep.explanation,results:await results(rep.id)});}catch(e){next(e)}});

r.put('/:id/results',async(req,res,next)=>{try{
  const rep=await own(req,res);if(!rep)return;
  const rows=(req.body.results||[]).filter(t=>t.test_name&&t.value!==''&&Number.isFinite(+t.value));
  if(!rows.length)return res.status(400).json({error:'Add at least one test result'});
  const n=v=>v===''||v==null||!Number.isFinite(+v)?null:+v;
  await db.query('DELETE FROM test_results WHERE report_id=?',[rep.id]);
  await db.query('INSERT INTO test_results(report_id,test_name,value,unit,ref_low,ref_high) VALUES ?',[rows.map(t=>[rep.id,canon(t.test_name).name.slice(0,150),+t.value,String(t.unit||'').slice(0,30),n(t.ref_low),n(t.ref_high)])]);
  await db.query('UPDATE reports SET verified=1 WHERE id=?',[rep.id]);
  res.json({ok:true});
}catch(e){next(e)}});

r.post('/:id/explain',aiLimiter,async(req,res,next)=>{try{
  const rep=await own(req,res);if(!rep)return;
  if(!rep.verified)return res.status(400).json({error:'Review and confirm the extracted results first'});
  const lang=Object.keys(LANG).includes(req.body?.lang)?req.body.lang:'en';
  const inLang=LANG[lang]?`\nWrite every JSON value in simple, everyday ${LANG[lang]}. Keep the JSON keys, test names, numbers and units in English.`:'';
  const rs=await results(rep.id),att=rs.filter(t=>['mild','moderate','serious'].includes(t.level));
  const hits=(await rag.retrieve((att.length?att:rs).map(t=>t.test_name).join(', '),6)).filter(h=>h.score>=0.3);
  const j=await gen(llm.REPORT_SYSTEM+inLang,`CONTEXT:\n${hits.length?rag.contextBlock(hits):'(none)'}\n\nREPORT: ${rep.title}\nRESULTS (${rs.length} tests, ${att.length} need attention):\n${rs.map(line).join('\n')}`,lang==='en'?900:2500);
  const text=JSON.stringify({lang,contains:String(j.contains||''),indicates:String(j.indicates||''),overall:String(j.overall||''),sources:[...new Set(hits.map(h=>h.source))]});
  await db.query('UPDATE reports SET explanation=? WHERE id=?',[text,rep.id]);
  res.json({explanation:text});
}catch(e){next(e)}});

// A friendly spoken explanation for the Listen button
const TALK=`You are MediBridge, a warm, friendly health guide talking aloud to a person with no medical background.
Speak naturally, like a kind friend: short sentences, very simple words, no lists, no headings, no symbols or markdown. About 120-180 words.
Cover, in your own flowing way: which kinds of tests were done; which results are outside the printed range and what each of those tests is about in everyday words; simple daily habits from the CONTEXT that can help; and a gentle reminder to talk to a doctor.
Do not read out every number or every normal result. Do not repeat yourself. Vary how you begin and move between points.
Use only the LEVEL and DIRECTION given. If everything is within range, say so cheerfully. Never diagnose or say what disease the person has, never name medicines, doses or supplements, and never say a result is dangerous or promise that everything is fine. For kidney, liver, thyroid, sodium or potassium results, say diet changes should be agreed with a doctor first.`;
r.post('/:id/talk',aiLimiter,async(req,res,next)=>{try{
  const rep=await own(req,res);if(!rep)return;
  if(!rep.verified)return res.status(400).json({error:'Review and confirm the extracted results first'});
  const lang=LANG[req.body?.lang];
  const rs=await results(rep.id),att=rs.filter(t=>['mild','moderate','serious'].includes(t.level));
  const hits=(await rag.retrieve((att.length?att:rs).map(t=>t.test_name).join(', ')+' healthy habits',6)).filter(h=>h.score>=0.3);
  const text=await llm.chat([{role:'system',content:TALK+(lang?`\nSpeak in simple, everyday ${lang}. Keep test names in English.`:'')},{role:'user',content:`CONTEXT:\n${hits.length?rag.contextBlock(hits):'(none)'}\n\nRESULTS:\n${rs.map(line).join('\n')}`}],lang?1800:500);
  res.json({text:String(text||'').replace(/[*#_]/g,'').trim()});
}catch(e){next(e)}});

r.post('/compare-advice',aiLimiter,async(req,res,next)=>{try{
  const reps=[];
  for(const id of [+req.body.a,+req.body.b]){const rep=await own({params:{id},user:req.user},res);if(!rep)return;reps.push({rep,rs:await results(id)});}
  const mb=new Map(reps[1].rs.map(t=>[t.key,t])),both=[],other=[];
  reps[0].rs.forEach(t=>{const o=mb.get(t.key);if(o){both.push([t,o]);mb.delete(t.key);}else other.push(t);});
  mb.forEach(t=>other.push(t));
  if(!both.length)return res.status(400).json({error:'These reports have no tests in common'});
  const att=[...both.flat(),...other].filter(t=>['mild','moderate','serious'].includes(t.level));
  const hits=(await rag.retrieve((att.length?att:both.map(p=>p[0])).map(t=>t.test_name).join(', ')+' healthy habits diet',6)).filter(h=>h.score>=0.3);
  const facts=both.map(([a,b])=>`${a.test_name}: earlier ${a.value} ${a.unit} (${LEVELS[a.level]}), later ${b.value} ${b.unit} (${LEVELS[b.level]}), expected ${b.ref_low}-${b.ref_high}, TREND: ${trendOf(a,b)}`).join('\n');
  const j=await gen(llm.COMPARE_SYSTEM,`CONTEXT:\n${hits.length?rag.contextBlock(hits):'(none)'}\n\nEARLIER REPORT: ${reps[0].rep.title}\nLATER REPORT: ${reps[1].rep.title}\nTESTS IN BOTH:\n${facts}\n\nOTHER RESULTS NEEDING ATTENTION:\n${other.filter(t=>['mild','moderate','serious'].includes(t.level)).map(line).join('\n')||'none'}`);
  res.json({trend:String(j.trend||''),suggestions:arr(j.suggestions),precautions:arr(j.precautions),improve:arr(j.improve)});
}catch(e){next(e)}});

r.delete('/:id',async(req,res,next)=>{try{const rep=await own(req,res);if(!rep)return;fs.unlink(rep.file_path,()=>{});await db.query('DELETE FROM reports WHERE id=?',[rep.id]);res.json({ok:true});}catch(e){next(e)}});
module.exports=r;