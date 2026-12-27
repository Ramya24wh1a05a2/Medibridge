const fs=require('fs'),Tesseract=require('tesseract.js');
// Reads a digital PDF and rebuilds each visual row (table cells joined by spaces)
async function pdfPages(file){
  const{getDocumentProxy}=await import('unpdf');
  const doc=await getDocumentProxy(new Uint8Array(fs.readFileSync(file)));
  const all=[];
  for(let p=1;p<=doc.numPages;p++){
    let out='';
    const c=await(await doc.getPage(p)).getTextContent();
    const rows={};
    c.items.filter(i=>i.str&&i.str.trim()).forEach(i=>{const y=Math.round(i.transform[5]/3);(rows[y]=rows[y]||[]).push(i);});
    Object.keys(rows).sort((a,b)=>b-a).forEach(y=>{out+=rows[y].sort((a,b)=>a.transform[4]-b.transform[4]).map(i=>i.str.trim()).join(' ')+'\n';});
    all.push(out);
  }
  return all;
}
// Turns one PDF page into a picture and reads it with OCR (for scanned pages)
const ocrOpts=()=>process.env.TESSDATA_PATH?{langPath:process.env.TESSDATA_PATH,gzip:false}:{};
const MAX_OCR_PAGES=10;
async function scannedText(file,pages){
  const mupdf=await import('mupdf');
  const doc=mupdf.Document.openDocument(fs.readFileSync(file),'application/pdf');
  const worker=await Tesseract.createWorker('eng',1,ocrOpts());
  const out={};
  try{
    await worker.setParameters({preserve_interword_spaces:'1',tessedit_pageseg_mode:'6'});
    for(const p of pages){
      const page=doc.loadPage(p),[x0,y0,x1,y1]=page.getBounds();
      // about 2500 px on the long side: sharp enough to read, without using too much memory
      const z=Math.min(4,2500/Math.max(x1-x0,y1-y0));
      const png=page.toPixmap(mupdf.Matrix.scale(z,z),mupdf.ColorSpace.DeviceGray,false,true).asPNG();
      out[p]=(await worker.recognize(Buffer.from(png))).data.text;
    }
  }finally{await worker.terminate();}
  return out;
}
async function extractText(file,mime){
  if(mime!=='application/pdf')return (await Tesseract.recognize(file,'eng',ocrOpts())).data.text;
  let pages;
  try{pages=await pdfPages(file);}catch(e){
    throw Object.assign(new Error(e.name==='PasswordException'?'This PDF has a password. Save a copy without the password and upload it again.':'This PDF could not be opened. It may be damaged.'),{status:422});
  }
  const scanned=pages.map((t,i)=>t.replace(/\s/g,'').length<30?i:-1).filter(i=>i>=0);
  if(scanned.length>MAX_OCR_PAGES)throw Object.assign(new Error(`This PDF has more than ${MAX_OCR_PAGES} scanned pages. Please upload only the report pages.`),{status:422});
  if(scanned.length){const o=await scannedText(file,scanned);scanned.forEach(i=>pages[i]+='\n'+o[i]);}
  return pages.join('\n');
}
// Matches lines like: "Hemoglobin 13.5 g/dL 13.0 - 17.0"
const RE=/^([A-Za-z][A-Za-z0-9 \/\(\)%.,-]*?)\s+(\d+(?:\.\d+)?)\s*(?:(?:H|L|HIGH|LOW|High|Low|\*)(?=\s))?\s*([A-Za-z%\/µ^0-9.]*)(?:\s+(?:H|L|HIGH|LOW|High|Low|\*))?\s+(?:(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)|([<>])\s*(\d+(?:\.\d+)?))/;
// Marks readings that are likely to be wrong, so the patient looks at them first
function doubt(r){
  const{value:v,unit,ref_low:lo,ref_high:hi}=r;
  if(lo!=null&&hi!=null&&lo>=hi)return 'The range looks wrong.';
  if((hi>0&&v>hi*5)||(lo>0&&v<lo/5))return 'Far outside the range. Check the decimal point.';
  if(!unit)return 'No unit was read.';
  return '';
}
function parseResults(text){
  return text.split('\n').map(raw=>{
    const source=raw.trim(),m=RE.exec(source.replace(/(\d),(?=\d)/g,'$1'));
    if(!m)return null;
    const r={test_name:m[1].trim(),value:+m[2],unit:m[3]||'',
      ref_low:m[4]!=null?+m[4]:m[6]==='>'?+m[7]:null,ref_high:m[5]!=null?+m[5]:m[6]==='<'?+m[7]:null};
    return{...r,source,check:doubt(r)};
  }).filter(Boolean);
}
const flag=r=>r.ref_low!=null&&r.value<r.ref_low?'below range':r.ref_high!=null&&r.value>r.ref_high?'above range':'within range';
module.exports={extractText,parseResults,flag};