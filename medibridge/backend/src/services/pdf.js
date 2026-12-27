const PDFDocument=require('pdfkit');
const LV={normal:'Normal',mild:'Mild concern',moderate:'Moderate concern',serious:'Serious concern',unknown:'No range'};
const COL={normal:'#12805a',mild:'#8a6100',moderate:'#a84f0c',serious:'#b3261e',unknown:'#555555'};
const BG={normal:'#e3f4ec',mild:'#fdf1cc',moderate:'#fde3d0',serious:'#fbdcda',unknown:'#eeeeee'};
const NAVY='#0d1b3d',BLUE='#2563ff',GREY='#5b6478',LINE='#dfe4ee',L=40,W=515,END=780;
const range=t=>t.ref_low!=null&&t.ref_high!=null?`${t.ref_low} to ${t.ref_high}`:t.ref_high!=null?`below ${t.ref_high}`:t.ref_low!=null?`above ${t.ref_low}`:'-';

exports.buildPdf=(res,{who,title,date,ex,rows})=>{
  const doc=new PDFDocument({size:'A4',margin:40,bufferPages:true,info:{Title:'MediBridge report summary'}});
  doc.pipe(res);
  let y;
  const text=(s,x,yy,o={},size=10,color=NAVY,bold=false)=>doc.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size).fillColor(color).text(String(s),x,yy,o);
  const room=h=>{if(y+h>END){doc.addPage();y=40;}};
  const head=(t,keep=60)=>{room(keep);doc.rect(L,y+1,4,14).fill(BLUE);text(t,L+12,y+1,{},13,NAVY,true);y+=26;};
  const band=(t,sub)=>{doc.rect(0,0,595,88).fill(NAVY);text(t,L,26,{width:W},20,'#ffffff',true);text(sub,L,56,{width:W,lineBreak:false,ellipsis:true},10,'#c9d6ff');y=108;};

  band('MediBridge report summary',title+(date?'   |   '+date:''));
  text(`Prepared for: ${who}`,L,y,{},10,NAVY,true);
  text(`Created: ${new Date().toISOString().slice(0,10)}`,L,y,{width:W,align:'right'},10,GREY);
  y+=24;

  const att=rows.filter(t=>['mild','moderate','serious'].includes(t.level));
  [[rows.length,'Tests checked','#eaf0ff',NAVY],[rows.filter(t=>t.level==='normal').length,'Within range',BG.normal,COL.normal],[att.length,'Need attention',BG.moderate,COL.moderate]].forEach(([n,label,bg,c],i)=>{
    const x=L+i*176;
    doc.roundedRect(x,y,163,54,8).fill(bg);
    text(n,x,y+9,{width:163,align:'center'},20,c,true);
    text(label,x,y+35,{width:163,align:'center'},9,c);
  });
  y+=74;

  if(ex)[['What this report contains',ex.contains],['What the results show',ex.indicates],['The big picture',ex.overall]].forEach(([t,body])=>{
    if(!body)return;
    const h=doc.font('Helvetica').fontSize(10.5).heightOfString(body,{width:W,lineGap:2});
    head(t,h+40);
    text(body,L,y,{width:W,lineGap:2},10.5);
    y+=h+14;
  });

  head('All results',80);
  const header=()=>{doc.rect(L,y,W,22).fill('#eaf0ff');[['Test',50],['Result',228],['Expected range',322],['Status',438]].forEach(([s,x])=>text(s,x,y+7,{lineBreak:false},9,NAVY,true));y+=22;};
  header();
  rows.forEach(t=>{
    const h=Math.max(26,doc.font('Helvetica').fontSize(10).heightOfString(t.test_name,{width:170})+14);
    if(y+h>END){doc.addPage();y=40;header();}
    const flagged=t.level!=='normal'&&t.level!=='unknown';
    text(t.test_name,50,y+8,{width:170},10,NAVY,flagged);
    text(`${t.value} ${t.unit||''}`,228,y+8,{width:90,lineBreak:false,ellipsis:true},10,flagged?COL[t.level]:NAVY,flagged);
    text(range(t),322,y+8,{width:110,lineBreak:false,ellipsis:true},10,GREY);
    doc.roundedRect(438,y+4,110,18,9).fill(BG[t.level]);
    text(LV[t.level],438,y+9,{width:110,align:'center',lineBreak:false},8.5,COL[t.level],true);
    y+=h;
    doc.moveTo(L,y).lineTo(L+W,y).lineWidth(.5).strokeColor(LINE).stroke();
  });

  y+=16;room(30);
  text('This is an educational summary, not a diagnosis. Please discuss these results with a doctor.',L,y,{width:W},9,GREY);

  // A page to take to the doctor. Questions come from fixed wording, not from AI.
  doc.addPage();
  band('My doctor visit sheet','Take this page to your appointment');
  head('Questions to ask');
  const qs=att.slice(0,8).map(t=>`My ${t.test_name} result is ${t.direction==='high'?'higher':'lower'} than the range on my report. What could be the reason?`);
  qs.push(att.length?'Do I need any of these tests again? If so, when?':'My results are inside the printed ranges. Is there anything I should still watch?');
  qs.push('Is there anything I should change in my daily habits?');
  qs.forEach((q,i)=>{
    const h=doc.font('Helvetica').fontSize(10.5).heightOfString(q,{width:W-24});
    room(h+9);
    doc.rect(L,y+1,10,10).lineWidth(1).strokeColor(BLUE).stroke();
    text(`${i+1}. ${q}`,L+20,y,{width:W-24},10.5);
    y+=h+9;
  });
  y+=8;
  [['How I have been feeling',3],['Medicines I take',3],["Doctor's advice",4]].forEach(([t,n])=>{
    const h=n*22+14;
    head(t,h+30);
    doc.roundedRect(L,y,W,h,8).lineWidth(1).strokeColor(LINE).stroke();
    for(let i=1;i<=n;i++)doc.moveTo(L+12,y+i*22).lineTo(L+W-12,y+i*22).lineWidth(.5).strokeColor(LINE).stroke();
    y+=h+14;
  });

  // Page numbers (the bottom margin is removed so writing there does not add a page)
  const{count}=doc.bufferedPageRange();
  for(let i=0;i<count;i++){doc.switchToPage(i);doc.page.margins.bottom=0;text(`MediBridge   |   Page ${i+1} of ${count}`,L,812,{width:W,align:'center',lineBreak:false},8,GREY);}
  doc.end();
};