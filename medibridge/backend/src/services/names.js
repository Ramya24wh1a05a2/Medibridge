// Maps the many ways labs write a test name ("Hb", "Haemoglobin", "HEMOGLOBIN (Hb)") onto one standard name.
const A=[
 ['HbA1c',/hba1c|a1c|glycated|glycosylated|glycohemoglobin|glyco hemoglobin/],
 ['MCHC',/^mchc|mean corpuscular hemoglobin conc/],
 ['MCH',/^mch\b|mean corpuscular hemoglobin/],
 ['MCV',/^mcv|mean corpuscular volume/],
 ['RDW',/^rdw|red cell distribution/],
 ['Hemoglobin',/^(haemoglobin|hemoglobin|hb|hgb)\b/],
 ['Red blood cell count',/^(total )?(rbc|red blood cell|red cell|erythrocyte)/],
 ['Hematocrit (PCV)',/^(pcv|packed cell|haematocrit|hematocrit|hct)/],
 ['White blood cell count',/^(total )?(wbc|white blood cell|white cell|leucocyte|leukocyte|tlc)|^total leuc/],
 ['Neutrophils',/^(neutrophil|polymorph|segmented)/],['Lymphocytes',/^lymphocyte/],['Eosinophils',/^eosinophil/],['Monocytes',/^monocyte/],['Basophils',/^basophil/],
 ['Platelet count',/^(platelet|plt|thrombocyte)/],
 ['ESR',/^esr|erythrocyte sedimentation/],
 ['Fasting blood sugar',/^(fbs|fasting)|fasting (blood )?(sugar|glucose)|(sugar|glucose) fasting/],
 ['Post-meal blood sugar',/ppbs|post ?prandial|post meal/],
 ['Random blood sugar',/^(rbs|random)|random (blood )?(sugar|glucose)/],
 ['Blood glucose',/^(blood )?(sugar|glucose)$/],
 ['Indirect bilirubin',/indirect|unconjugated/],['Direct bilirubin',/direct|conjugated/],['Total bilirubin',/bilirubin|^t bil/],
 ['SGPT (ALT)',/^(sgpt|alt|alanine)/],['SGOT (AST)',/^(sgot|ast|aspartate)/],
 ['Alkaline phosphatase',/^(alkaline|alk phos|alp)\b/],['GGT',/^(ggt|gamma)/],
 ['Albumin',/^(serum )?albumin/],['Total protein',/protein/],
 ['Serum creatinine',/creatinine/],['BUN',/^bun\b|urea nitrogen/],['Blood urea',/^(blood |serum )?urea/],['Uric acid',/uric/],
 ['Sodium',/^(serum )?(sodium|na)\b/],['Potassium',/^(serum )?(potassium|k)\b/],['Chloride',/^(serum )?(chloride|cl)\b/],['Calcium',/^(serum )?(total )?calcium/],
 ['TSH',/^tsh|thyroid stimulating/],['Free T4',/free t4|ft4/],['Free T3',/free t3|ft3/],['T4',/^(total )?(t4|thyroxine)/],['T3',/^(total )?(t3|triiodo)/],
 ['Vitamin D (25-OH)',/vitamin d|vit d|25 oh|25 hydroxy/],['Vitamin B12',/b12|cobalamin/],['Ferritin',/ferritin/],
 ['VLDL cholesterol',/vldl/],['LDL cholesterol',/ldl/],['HDL cholesterol',/hdl/],['Triglycerides',/triglycerid|^tg\b/],['Total cholesterol',/cholesterol/]
];
const clean=s=>String(s).toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
exports.canon=raw=>{
  const orig=String(raw).replace(/\s+/g,' ').trim();
  const n=clean(orig.replace(/\(.*?\)/g,' '))||clean(orig);
  const hit=A.find(a=>a[1].test(n));
  let name=hit?hit[0]:orig;
  if(hit&&/absolute|\babs\b/i.test(orig))name+=' (absolute)';
  return{name,key:hit?name.toLowerCase():n};
};
