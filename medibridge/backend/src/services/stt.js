// Speech to text with Whisper, running on this computer. The first use downloads the model (needs internet once).
const NAMES={en:'english',te:'telugu',hi:'hindi'};
let loading;
function load(){
  if(!loading){
    const model=process.env.WHISPER_MODEL||'Xenova/whisper-small';
    console.log('Loading speech model',model,'(the first time can take several minutes)...');
    loading=import('@huggingface/transformers')
      .then(({pipeline})=>pipeline('automatic-speech-recognition',model,{dtype:'q8'}))
      .then(p=>{console.log('Speech model ready.');return p;})
      .catch(e=>{loading=null;throw e;});
  }
  return loading;
}
// The page sends a 16 kHz, mono, 16-bit WAV file with a 44-byte header
function samples(wav){
  if(wav.length<46||wav.toString('ascii',0,4)!=='RIFF')throw Object.assign(new Error('The recording could not be read. Please try again.'),{status:400});
  const out=new Float32Array((wav.length-44)>>1);
  for(let i=0;i<out.length;i++)out[i]=wav.readInt16LE(44+i*2)/32768;
  return out;
}
exports.load=load;
exports.transcribe=async(base64,lang)=>{
  const audio=samples(Buffer.from(base64,'base64'));
  const run=await load();
  const r=await run(audio,{language:NAMES[lang]||'english',task:'transcribe'});
  return String(r.text||'').trim();
};