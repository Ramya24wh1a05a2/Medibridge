const r=require('express').Router(),fs=require('fs'),db=require('../config/db'),auth=require('../middleware/auth'),{aiLimiter}=require('../middleware/limits'),upload=require('../middleware/upload'),rag=require('../services/rag'),llm=require('../services/llm'),stt=require('../services/stt'),{flag,extractText,parseResults}=require('../services/extract');
r.use(auth);

const KINDS=['prescription','report','other'];
// Guess the document type from prescription shorthand (Tab, BD, 1-0-1, after food...) or lab-style result lines
const RXSIG=/\brx\b|\b(tab|tabs|tablet|cap|caps|capsule|syp|syrup|inj|injection|oint|drops)\b|\b(bd|bid|tds|tid|qid|od|sos|hs)\b|\b\d\s?-\s?\d\s?-\s?\d\b|after (food|meals?)|before (food|meals?)|\b[ab]\/f\b/gi;
const detect=t=>(t.match(RXSIG)||[]).length>=3?'prescription':parseResults(t).length>=3?'report':'other';
const EMERG=/chest pain|can'?t breathe|cannot breathe|trouble breathing|difficulty (in )?breathing|short(ness)? of breath|stroke|face droop|slurred speech|severe bleeding|bleeding (a lot|heavily)|unconscious|passed out|fainted|seizure|overdose|poison|suicid|kill myself|end my life|self[- ]harm|heart attack/i;
const EMERG_NOTE='If this may be an emergency, please call your local emergency number (for example 112 in India or 911 in the US) or go to the nearest hospital right now.';
const DISCLAIMER='This explanation does not replace professional medical advice.';
// Replies in the language chosen on the page ('te' or 'hi'); anything else means English
const LANGS={
  te:{name:'Telugu',emerg:'ఇది అత్యవసర పరిస్థితి అయితే, వెంటనే మీ స్థానిక అత్యవసర నంబర్‌కు (ఉదాహరణకు భారతదేశంలో 112) కాల్ చేయండి లేదా దగ్గరలోని ఆసుపత్రికి వెళ్లండి.',disc:'ఈ వివరణ వృత్తిపరమైన వైద్య సలహాకు ప్రత్యామ్నాయం కాదు.'},
  hi:{name:'Hindi',emerg:'अगर यह आपातकाल हो सकता है, तो तुरंत अपने स्थानीय आपातकालीन नंबर (जैसे भारत में 112) पर कॉल करें या नज़दीकी अस्पताल जाएँ।',disc:'यह व्याख्या पेशेवर चिकित्सा सलाह का विकल्प नहीं है।'}
};
const tidy=t=>t.replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim();

// 1. Read the text of a photo or PDF so the patient can check it
r.post('/upload',aiLimiter,upload.single('file'),async(req,res,next)=>{try{
  if(!req.file)return res.status(400).json({error:'Choose a photo or PDF to attach'});
  let text;
  try{text=tidy(await extractText(req.file.path,req.file.mimetype));}catch(e){fs.unlink(req.file.path,()=>{});throw e;}
  if(text.length<15){fs.unlink(req.file.path,()=>{});return res.status(422).json({error:'I could not read any text in this file. Please try a clearer, well-lit photo or a PDF that contains text.'});}
  const kind=detect(text);
  const[x]=await db.query('INSERT INTO chat_documents(user_id,kind,file_name,file_path,extracted_text) VALUES(?,?,?,?,?)',[req.user.id,kind,String(req.file.originalname).slice(0,150),req.file.path,text.slice(0,12000)]);
  res.json({documentId:x.insertId,kind,text:text.slice(0,6000)});
}catch(e){next(e)}});

const myDoc=async(req)=>(await db.query('SELECT * FROM chat_documents WHERE id=? AND user_id=?',[req.params.id,req.user.id]))[0][0];

// 2. The patient confirms (and may correct) the text and the document type
r.put('/documents/:id',async(req,res,next)=>{try{
  const d=await myDoc(req);if(!d)return res.status(404).json({error:'Document not found'});
  const text=tidy(String(req.body.text||'')).slice(0,6000),kind=KINDS.includes(req.body.kind)?req.body.kind:d.kind;
  if(text.length<15)return res.status(400).json({error:'The text is too short. Please check it or remove the file.'});
  await db.query('UPDATE chat_documents SET verified_text=?,kind=?,verified=1 WHERE id=?',[text,kind,d.id]);
  res.json({ok:true,kind});
}catch(e){next(e)}});

// 3. Cancel an attachment that was never used
r.delete('/documents/:id',async(req,res,next)=>{try{
  const d=await myDoc(req);if(!d)return res.status(404).json({error:'Document not found'});
  if(d.conversation_id)return res.status(400).json({error:'This document is already part of a chat'});
  fs.unlink(d.file_path,()=>{});await db.query('DELETE FROM chat_documents WHERE id=?',[d.id]);
  res.json({ok:true});
}catch(e){next(e)}});

// Voice typing: the page sends a short WAV recording and gets the words back. Whisper runs on this computer.
r.post('/voice',aiLimiter,async(req,res,next)=>{try{
  const audio=String(req.body.audio||'');
  if(!audio)return res.status(400).json({error:'No recording was received. Please try again.'});
  res.json({text:await stt.transcribe(audio,req.body.lang)});
}catch(e){
  if(e.status)return next(e);
  console.error('Speech to text failed:',e);
  res.status(500).json({error:'Voice to text failed: '+String(e.message).slice(0,160)});
}});

// 4. Chat: normal questions, questions about a saved report, or questions about one uploaded document
r.post('/',aiLimiter,async(req,res,next)=>{try{
  const{message,reportId,documentId}=req.body;const L=req.body.lang==='te'?LANGS.te:req.body.lang==='hi'?LANGS.hi:null;let cid=req.body.conversationId,doc=null;
  if(!message||message.length>1000)return res.status(400).json({error:'Enter a question under 1000 characters'});
  if(cid){
    const[[c]]=await db.query('SELECT id FROM conversations WHERE id=? AND user_id=?',[cid,req.user.id]);
    if(!c)return res.status(404).json({error:'Conversation not found'});
    doc=(await db.query('SELECT kind,file_name,verified_text FROM chat_documents WHERE conversation_id=? AND user_id=?',[cid,req.user.id]))[0][0]||null;
  }else{
    if(reportId&&documentId)return res.status(400).json({error:'Choose either a saved report or an uploaded document, not both.'});
    if(reportId){const[[p]]=await db.query('SELECT id FROM reports WHERE id=? AND user_id=?',[reportId,req.user.id]);if(!p)return res.status(404).json({error:'Report not found'});}
    if(documentId){const[[d]]=await db.query('SELECT id FROM chat_documents WHERE id=? AND user_id=? AND verified=1 AND conversation_id IS NULL',[documentId,req.user.id]);if(!d)return res.status(404).json({error:'Document not found. Please attach and confirm it again.'});}
    cid=(await db.query('INSERT INTO conversations(user_id,report_id) VALUES(?,?)',[req.user.id,reportId||null]))[0].insertId;
    if(documentId){
      await db.query('UPDATE chat_documents SET conversation_id=? WHERE id=?',[cid,documentId]);
      doc=(await db.query('SELECT kind,file_name,verified_text FROM chat_documents WHERE id=?',[documentId]))[0][0];
    }
  }
  const[[conv]]=await db.query('SELECT report_id FROM conversations WHERE id=?',[cid]);
  let ctx='NO REPORT SELECTED.\n\n',out=[];
  if(doc){
    ctx=`UPLOADED DOCUMENT (type: ${doc.kind}, file: ${doc.file_name}). Text read from the file and checked by the patient:\n"""\n${doc.verified_text}\n"""\n\n`;
  }else if(conv.report_id){
    const[t]=await db.query('SELECT test_name,value,unit,ref_low,ref_high FROM test_results WHERE report_id=?',[conv.report_id]);
    const rows=t.map(x=>({...x,status:flag({value:+x.value,ref_low:x.ref_low,ref_high:x.ref_high})}));
    out=rows.filter(x=>x.status!=='within range').map(x=>x.test_name);
    ctx='USER REPORT RESULTS:\n'+rows.map(x=>`${x.test_name}: ${+x.value} ${x.unit} (printed range ${x.ref_low}-${x.ref_high}) STATUS: ${x.status}`).join('\n')+'\n\n';
  }
  const hits=(await rag.retrieve(message+' '+out.join(', '),3)).filter(h=>h.score>=0.3);
  const[hist]=await db.query('SELECT role,content FROM messages WHERE conversation_id=? ORDER BY id DESC LIMIT 6',[cid]);
  const kb=hits.length?rag.contextBlock(hits):'(no matching entries)';
  const inLang=L?`\nLANGUAGE: Write the whole answer in simple, everyday ${L.name}, even if the question or earlier messages are in another language. This replaces "simple English" above. Translate any fixed sentence you are told to say. Keep medicine names, test names, numbers and units in English. If the answer is general information, keep the prefix "General information:" in English. Do not add the closing disclaimer about medical advice; the app adds it.`:'';
  let answer=await llm.chat([{role:'system',content:(doc?llm.SYSTEM+'\n'+llm.DOC_RULES:llm.SYSTEM)+inLang},...hist.reverse(),{role:'user',content:`${ctx}CONTEXT:\n${kb}\n\nQUESTION: ${message}`}],L?(doc?2500:1500):doc?700:350);
  if(doc&&(L||!/does not replace professional medical advice/i.test(answer)))answer=answer.trim()+'\n\n'+(L?L.disc:DISCLAIMER);
  if(EMERG.test(message))answer=(L?L.emerg:EMERG_NOTE)+'\n\n'+answer;
  const src=hits.length&&!doc&&!/^general information/i.test(answer.trim())?[...new Set(hits.map(h=>h.source))].join('; '):'';
  await db.query('INSERT INTO messages(conversation_id,role,content) VALUES(?,?,?)',[cid,'user',message]);
  await db.query('INSERT INTO messages(conversation_id,role,content,sources) VALUES(?,?,?,?)',[cid,'assistant',answer,src]);
  res.json({conversationId:cid,answer,sources:src});
}catch(e){next(e)}});
module.exports=r;