// Rebuilds vector_store.json from knowledge/*.md (one chunk per paragraph).
// Rewritten replacement: the original file was not available.
require('dotenv').config();
const fs=require('fs'),path=require('path'),{addChunks}=require('../src/services/rag');
const dir=path.join(__dirname,'../knowledge');
const chunks=fs.readdirSync(dir).filter(f=>f.endsWith('.md')).flatMap(f=>{
  const[first,...rest]=fs.readFileSync(path.join(dir,f),'utf8').replace(/\r/g,'').split('\n');
  const source=first.replace(/^Source:\s*/i,'').trim();
  return rest.join('\n').split(/\n\s*\n/).map(t=>t.trim()).filter(Boolean).map(text=>({text,source}));
});
addChunks(chunks).then(()=>console.log(`Ingested ${chunks.length} chunks`)).catch(e=>{console.error(e.message);process.exit(1);});
