// Retrieval-Augmented Generation store: chunks + OpenRouter embeddings, searched by cosine similarity.
// Saved in backend/vector_store.json (no separate vector server needed).
const fs=require('fs'),path=require('path'),{embed}=require('./llm');
const FILE=path.join(__dirname,'../../vector_store.json');
const load=()=>fs.existsSync(FILE)?JSON.parse(fs.readFileSync(FILE,'utf8')):[];
const cos=(a,b)=>{let d=0,x=0,y=0;for(let i=0;i<a.length;i++){d+=a[i]*b[i];x+=a[i]*a[i];y+=b[i]*b[i];}return d/Math.sqrt(x*y);};
exports.addChunks=async chunks=>{
  const emb=await embed(chunks.map(x=>x.text));
  fs.writeFileSync(FILE,JSON.stringify(chunks.map((c,i)=>({...c,embedding:emb[i]}))));
};
exports.retrieve=async(q,n=4)=>{
  const store=load();
  if(!store.length)throw new Error('Knowledge base is empty. Run: npm run ingest');
  const[qe]=await embed([q]);
  return store.map(x=>({text:x.text,source:x.source,score:cos(qe,x.embedding)})).sort((a,b)=>b.score-a.score).slice(0,n);
};
exports.contextBlock=h=>h.map((x,i)=>`[${i+1}] (${x.source}) ${x.text}`).join('\n\n');
