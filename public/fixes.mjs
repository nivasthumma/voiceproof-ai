// Safer wording for values that speech can change. A suggestion only counts once fresh takes have tested it.
const digits={'te-IN':'సున్నా ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది','hi-IN':'शून्य एक दो तीन चार पाँच छह सात आठ नौ','en-IN':'zero one two three four five six seven eight nine'};
const parts={'hi-IN':['रात','सुबह','दोपहर','शाम'],'te-IN':['రాత్రి','ఉదయం','మధ్యాహ్నం','సాయంత్రం']};
export const fixId=id=>id+'-fix';
export function suggestFix(item){
  if(item.valueType==='digits'&&digits[item.language]){
    const names=digits[item.language].split(' ');
    const found=[...item.text.matchAll(/\d(?:[\d ]*\d)?/g)].filter(m=>m[0].replaceAll(' ','')===item.expected);
    if(found.length!==1)return null;
    return {text:item.text.replace(found[0][0],item.expected.match(/.{1,2}/g).map(pair=>[...pair].map(d=>names[d]).join(' ')).join(', ')),why:'Spell out the digits in pairs, with a comma after each pair'};
  }
  if(item.valueType==='time'&&parts[item.language]){
    const m=item.text.match(/\b(\d{1,2}):(\d{2})\s*([AP])M\b/i);if(!m||+m[1]<1||+m[1]>12)return null;
    const hour=+m[1]%12+(m[3].toUpperCase()==='P'?12:0),[night,morning,noon,evening]=parts[item.language];
    return {text:item.text.replace(m[0],(hour<4||hour>19?night:hour<12?morning:hour<16?noon:evening)+' '+m[1]+':'+m[2]),why:'Name the part of the day instead of AM or PM'};
  }
  return null;
}
