const fs = require('fs'), path = require('path');
const file = path.join(__dirname, 'index.html');
const old = fs.readFileSync(file, 'utf8');
let s = old;

if (!s.includes('body:{message:m,lang:')) {
  if (!s.includes('body:{message:m,')) throw new Error('Chat line not found.');
  s = s.replace('body:{message:m,', () => "body:{message:m,lang:localStorage.mbl||'en',");
}

if (!s.includes("e.target.matches('select.lang')")) {
  const mark = "fillLang();setChips('none');";
  if (!s.includes(mark)) throw new Error('Language line not found.');
  s = s.replace(mark, () => mark + `
document.addEventListener('change',async e=>{
 if(!e.target.matches('select.lang'))return;
 localStorage.mbl=e.target.value;
 if(!$('#history').classList.contains('on')||!$('#detail').innerHTML||!RID)return;
 toast('Writing the summary…');
 try{await api(\`/reports/\${RID}/explain\`,{method:'POST',body:{lang:e.target.value}});openRep(RID);}
 catch(err){toast(err.message,1);}
});`);
}

if (s === old) console.log('index.html is already updated.');
else {
  fs.writeFileSync(path.join(__dirname, 'index.backup.html'), old);
  fs.writeFileSync(file, s);
  console.log('Done. index.html updated.');
}