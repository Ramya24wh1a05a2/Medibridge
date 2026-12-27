// Concern level = how far a result is outside the range printed on the report,
// measured in "range widths" (range width = high - low). Not a clinical severity score.
//   inside range            -> normal
//   outside by up to 0.25   -> mild
//   outside by up to 1.0    -> moderate
//   outside by more than 1  -> serious
module.exports=r=>{
  const v=+r.value,lo=r.ref_low==null?null:+r.ref_low,hi=r.ref_high==null?null:+r.ref_high;
  if(lo==null&&hi==null)return{level:'unknown',direction:'none',gap:0};
  const w=(lo!=null&&hi!=null&&hi>lo)?hi-lo:(Math.abs(lo??hi)||1);
  let gap=0,direction='none';
  if(lo!=null&&v<lo){gap=(lo-v)/w;direction='low';}else if(hi!=null&&v>hi){gap=(v-hi)/w;direction='high';}
  const level=gap===0?'normal':gap<=0.25?'mild':gap<=1?'moderate':'serious';
  return{level,direction,gap:Math.round(gap*1000)/1000};
};
