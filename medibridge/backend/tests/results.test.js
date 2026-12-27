// Run from the backend folder with: node --test
const test=require('node:test'),assert=require('node:assert');
const{parseResults,flag}=require('../src/services/extract'),grade=require('../src/services/grade'),{canon}=require('../src/services/names');

test('reads a result line with its unit and range',()=>{
  const line='Hemoglobin 13.5 g/dL 13.0 - 17.0';
  assert.deepStrictEqual(parseResults(line),[{test_name:'Hemoglobin',value:13.5,unit:'g/dL',ref_low:13,ref_high:17,source:line,check:''}]);
});
test('reads commas, high flags and one-sided ranges',()=>{
  const[a]=parseResults('Platelet Count 2,50,000 /cumm 150000 - 410000');
  assert.strictEqual(a.value,250000);
  const[b]=parseResults('Total Cholesterol 240 H mg/dL < 200');
  assert.deepStrictEqual([b.value,b.unit,b.ref_low,b.ref_high],[240,'mg/dL',null,200]);
});
test('ignores lines that are not results',()=>{
  assert.deepStrictEqual(parseResults('Patient Name: Ram\nDate: 26-12-2026'),[]);
});
test('flags values against the printed range',()=>{
  const range={ref_low:10,ref_high:20};
  assert.strictEqual(flag({...range,value:9}),'below range');
  assert.strictEqual(flag({...range,value:10}),'within range');
  assert.strictEqual(flag({...range,value:21}),'above range');
});
test('grades the concern level at each boundary',()=>{
  const level=value=>grade({value,ref_low:10,ref_high:20}).level;
  assert.deepStrictEqual([20,22.5,23,30,31].map(level),['normal','mild','moderate','moderate','serious']);
  assert.strictEqual(grade({value:5,ref_low:null,ref_high:null}).level,'unknown');
});
test('treats different spellings as one test',()=>{
  for(const n of ['Hb','Haemoglobin','HEMOGLOBIN (Hb)'])assert.strictEqual(canon(n).name,'Hemoglobin');
});
test('marks a likely misread value for checking',()=>{
  assert.match(parseResults('Hemoglobin 135 g/dL 13.0 - 17.0')[0].check,/decimal/);
});