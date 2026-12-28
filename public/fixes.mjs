// Safer wording for values that speech can change. A suggestion only counts once fresh takes have tested it.
const digits={'te-IN':'సున్నా ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది','hi-IN':'शून्य एक दो तीन चार पाँच छह सात आठ नौ','en-IN':'zero one two three four five six seven eight nine'};
const parts={'hi-IN':['रात','सुबह','दोपहर','शाम'],'te-IN':['రాత్రి','ఉదయం','మధ్యాహ్నం','సాయంత్రం']};
export const fixId=id=>id+'-fix';
const spell=(value,language)=>{
  if(!digits[language])return null;
  const names=digits[language].split(' ');return value.match(/.{1,2}/g).map(pair=>[...pair].map(d=>names[d]).join(' ')).join(', ');
};
function clock(raw,language){
  const m=raw.match(/^(\d{1,2})(?:[:.](\d{2}))?\s*([AP])\.?M\b\.?$/i);if(!m||!parts[language]||+m[1]<1||+m[1]>12)return null;
  const hour=+m[1]%12+(m[3].toUpperCase()==='P'?12:0),[night,morning,noon,evening]=parts[language];
  return (hour<4||hour>19?night:hour<12?morning:hour<16?noon:evening)+' '+m[1]+(m[2]?':'+m[2]:language==='hi-IN'?' बजे':' గంటలకు');
}
const why={digits:'Spell out the digits in pairs, with a comma after each pair',time:'Name the part of the day instead of AM or PM'};
export function suggestFix(item){
  if(item.details){
    let text=item.text,from=0;const used=new Set();
    for(const d of item.details){
      const at=text.indexOf(d.raw,from);if(at<0)continue;
      const safer=d.type==='digits'?spell(d.value,item.language):d.type==='time'?clock(d.raw,item.language):null;
      if(!safer){from=at+d.raw.length;continue;}
      text=text.slice(0,at)+safer+text.slice(at+d.raw.length);from=at+safer.length;used.add(why[d.type]);
    }
    return used.size?{text,why:[...used].join('. ')}:null;
  }
  if(item.valueType==='digits'){
    const found=[...item.text.matchAll(/\d(?:[\d ]*\d)?/g)].filter(m=>m[0].replaceAll(' ','')===item.expected),safer=spell(item.expected,item.language);
    return found.length===1&&safer?{text:item.text.replace(found[0][0],safer),why:why.digits}:null;
  }
  if(item.valueType==='time'){
    const raw=item.text.match(/\b\d{1,2}:\d{2}\s*[AP]M\b/i)?.[0],safer=raw&&clock(raw,item.language);
    return safer?{text:item.text.replace(raw,safer),why:why.time}:null;
  }
  return null;
}
