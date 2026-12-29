// Public home page: hear a published clip, answer, then see what was requested.
const $=id=>document.getElementById(id),element=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const language=code=>new Intl.DisplayNames('en',{type:'language'}).of(code.split('-')[0]);
export async function startChallenges({post,questions}){
  const list=await (await post('challenges')).json();if(!list.length)return false;
  let at=0;
  async function player(id,index,label){
    const audio=element('audio');audio.controls=true;audio.setAttribute('aria-label',label);
    audio.src=URL.createObjectURL(await (await post('challenge-audio',{id,index})).blob());return audio;
  }
  async function show(){
    const c=list[at];$('form').hidden=true;$('again').hidden=true;
    $('title').textContent='Can you catch what the AI voice got wrong?';
    $('guide').textContent='Clip '+(at+1)+' of '+list.length+' · '+language(c.language)+'. Play it to the end. '+(questions[c.valueType]||'Type the detail you heard.')+' It may or may not contain a mistake.';
    const audio=await player(c.id,0,'Challenge recording');$('clips').replaceChildren(audio);
    $('answer').value='';$('field').hidden=false;$('voteField').hidden=true;$('rating').parentElement.hidden=true;
    $('submit').disabled=$('unclear').disabled=true;audio.onended=()=>{$('submit').disabled=$('unclear').disabled=false;};
    $('form').hidden=false;
    let sent=false;
    const answer=async value=>{
      if(sent||$('submit').disabled)return;sent=true;$('submit').disabled=$('unclear').disabled=true;
      try{await reveal(c,value,await (await post('challenge-answer',{id:c.id,value})).json(),audio);}
      catch(e){sent=false;$('submit').disabled=$('unclear').disabled=false;$('guide').textContent=e.message;}
    };
    $('form').onsubmit=e=>{e.preventDefault();answer($('answer').value.trim());};$('unclear').onclick=()=>answer(null);
  }
  async function reveal(c,value,r,audio){
    $('form').hidden=true;$('title').textContent=r.matched===true?'You heard what was requested':r.matched===false?'You heard something different':'Hard to tell?';
    $('guide').textContent='Here is what the voice was asked to say.';
    const box=element('div');box.className='reveal '+(r.matched===true?'good':'flag');
    box.append(element('p','Asked to say: '+r.prompt),element('p','Correct value: '+r.expected),element('p','You heard: '+(value??'couldn’t tell')),element('p','Speech recognition wrote: '+(r.transcript||'nothing')));
    if(r.verbatim)box.append(element('p','Word for word: '+r.verbatim));
    const facts=element('div');for(const v of r.voices)facts.append(element('p',v.label+': '+v.missed+' of '+v.takes+' transcripts differ. '+v.verdict+'.'));
    const n=r.visitors&&r.visitors.correct+r.visitors.other+r.visitors.unsure;
    if(n)facts.append(element('p',r.visitors.correct+' of '+n+(n===1?' visitor':' visitors')+' heard the requested value.'));
    if(r.fix)facts.append(element('p','Suggested fix: '+r.fix.why.toLowerCase()+'. '+r.fix.correct+' of '+r.fix.takes+' fresh takes came back correct.'));
    $('clips').replaceChildren(element('p',r.voice),audio,box);
    if(r.comparison)$('clips').append(element('p','Compare the other voice'),await player(c.id,1,'Comparison recording'));
    $('clips').append(facts);
    const more=at+1<list.length,next=element('button',more?'Next clip':'Start again');next.className='primary';next.onclick=()=>{at=more?at+1:0;show().catch(e=>{$('guide').textContent=e.message;});};
    $('clips').append(next);$('title').tabIndex=-1;$('title').focus();
  }
  await show();return true;
}
