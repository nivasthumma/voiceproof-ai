import {cases} from './cases.mjs';

export const version = '2.0';
export const types = {currency:'currency',phone:'digits',code:'digits',date:'date',time:'time',
  decimal:'decimal',percentage:'percent',address:'digits',name:'name',mixed:'currency',measurement:'measure',similar:'currency'};
const languages = [
  ['en-IN','English','Read the following detail'],
  ['te-IN','Telugu','ఈ వివరాన్ని చదవండి'],
  ['hi-IN','Hindi','यह जानकारी पढ़ें'],
  ['ta-IN','Tamil','இந்த விவரத்தைப் படிக்கவும்'],
  ['kn-IN','Kannada','ಈ ವಿವರವನ್ನು ಓದಿ'],
  ['ml-IN','Malayalam','ഈ വിവരം വായിക്കുക']
];
// Each row describes a matched challenge, repeated across six language contexts.
const challenges = [
  ['currency','Bill','₹1,500.75','1500.75'], ['currency','Balance','₹10,05,050','1005050'],
  ['phone','Fictional phone','00000 01942','0000001942'], ['code','Verification code','007401','007401'],
  ['date','Appointment (DD/MM/YYYY)','03/04/2027','2027-04-03'], ['date','Due date','27/12/2026','2026-12-27'],
  ['time','Departure','11:45 PM','23:45'], ['time','Arrival','12:05 AM','00:05'],
  ['decimal','Reading','0.005','0.005'], ['percentage','Rate','0.05%','0.05'],
  ['percentage','Discount','12.75%','12.75'], ['address','Test PIN','560001','560001'],
  ['name','Fictional stop','Nila Gate','Nila Gate'], ['mixed','Friday payment','₹99.99','99.99'],
  ['measurement','Weight','2.5 kilograms','2.5 kg'], ['measurement','Capacity','250 millilitres','250 ml'],
  ['similar','Invoice','₹1,05,000','105000'], ['similar','Invoice','₹1,050','1050']
];
function metadata(category,scriptType) {
  return {category,valueType:types[category],acceptedVariants:[],scriptType,
    difficulty:['currency','date','code','similar'].includes(category)?'hard':'moderate',
    risk:['name','mixed'].includes(category)?'medium':'high',datasetVersion:version,validation:'Requires native-speaker validation'};
}
export const library = [
  ...cases.map(c => ({...c,...metadata('currency',c.id==='te-01'?'romanized':c.language==='en-IN'?'latin':'mixed'),expected:String(c.expected)})),
  ...languages.flatMap(([language,label,intro]) => challenges.map(([category,field,value,expected],i) => ({
    id:language.slice(0,2)+'-b'+String(i+1).padStart(2,'0'), language,label,
    text:intro+' — '+field+': '+value+'.',expected,...metadata(category,language==='en-IN'?'latin':'mixed')
  }))),
  {id:'te-native',language:'te-IN',label:'Telugu',text:'మీ మొత్తం బిల్లు ₹1,05,050.',expected:'105050',...metadata('currency','native')},
  {id:'hi-native',language:'hi-IN',label:'Hindi',text:'आपका बिल ₹१,५०० है।',expected:'1500',...metadata('currency','native')}
];
export const fields = Object.keys(library[0]);
export function validateCase(row) {
  if (!row || !fields.every(key=>key==='acceptedVariants' || typeof row[key]==='string' && row[key].trim() && row[key].length<=500)) throw Error('Missing or invalid case field.');
  if (!/^[a-z0-9-]{1,48}$/.test(row.id) || !languages.some(([code])=>code===row.language) ||
    !Object.hasOwn(types,row.category) || types[row.category]!==row.valueType ||
    !['mixed','native','latin','romanized'].includes(row.scriptType) ||
    !['easy','moderate','hard'].includes(row.difficulty) || !['low','medium','high'].includes(row.risk) ||
    !Array.isArray(row.acceptedVariants) || row.acceptedVariants.length>20 ||
    row.acceptedVariants.some(v=>typeof v!=='string'||!v.trim()||v.length>100)) throw Error('Invalid case metadata or variants.');
  return Object.fromEntries(fields.map(k=>[k,row[k]]));
}
function csvRows(text) {
  let rows=[],row=[],field='',quoted=false,closed=false;
  for(let i=0;i<=text.length;i++){
    const c=text[i];
    if(quoted){
      if(c===undefined) throw Error('Unclosed CSV quote.');
      if(c==='"' && text[i+1]==='"'){field+='"';i++;} else if(c==='"'){quoted=false;closed=true;} else field+=c;
    } else if(c===',' || c==='\n' || c===undefined){
      row.push(field);field='';closed=false;
      if(c!==','){if(row.some(Boolean))rows.push(row);row=[];}
    } else if(c==='"'&&!field&&!closed) quoted=true;
    else if(closed || c==='"') throw Error('Invalid CSV quoting.');
    else field+=c;
  }
  return rows;
}
export function importCases(text,format,existing=library) {
  let rows;
  text=text.replace(/^\uFEFF/,'');
  if(format==='json') rows=JSON.parse(text);
  else {
    const [headers,...records]=csvRows(text.replaceAll('\r\n','\n'));
    if(!headers || new Set(headers).size!==headers.length || !fields.every(f=>headers.includes(f))) throw Error('Invalid CSV headers.');
    rows=records.map(cells=>{
      if(cells.length!==headers.length)throw Error('Invalid CSV row width.');
      const r=Object.fromEntries(headers.map((h,i)=>[h,cells[i]]));
      r.acceptedVariants=JSON.parse(r.acceptedVariants);return r;
    });
  }
  if(!Array.isArray(rows)||!rows.length||rows.length>500)throw Error('Import 1–500 cases at a time.');
  const ids=new Set(existing.map(r=>r.id)), prompts=new Set(existing.map(r=>r.language+'|'+r.text.trim()));
  return rows.map(row=>{
    const r=validateCase(row), prompt=r.language+'|'+r.text.trim();
    if(ids.has(r.id)||prompts.has(prompt))throw Error('Duplicate case: '+r.id);
    ids.add(r.id);prompts.add(prompt);return r;
  });
}

