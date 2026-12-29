import {generate,grammarFor,load,promptFor} from './engine.js';
const $=id=>document.getElementById(id);
const seconds=ms=>(ms/1000).toFixed(2)+' s';
const examples=[
 ['What kind of food are you interested in?','h a i f'],
 ['Okay, how many tickets do you need?','i n o t'],
 ['Would you like something to drink?','i w s w'],
 ['Is there anything else I can do?','t a t y'],
 ['How can I help you?','i n t g h']
];
let example=0,ready=false,busy=false;
function input(){
  const raw=$('keys').value.toLowerCase().replace(/\s/g,'');
  return {keys:[...raw],context:$('context').value.replace(/[\r\n]/g,' '),said:$('said').value.replace(/[\r\n]/g,' ')};
}
function refresh(){
  const data=input(),n=data.keys.length,valid=n>=1&&n<=16&&data.keys.every(k=>/^[a-z]$/.test(k));
  $('count').textContent=valid?n+' words':'Use 1–16 letters';
  $('go').disabled=!valid||busy||!ready;
  $('go').textContent=busy?'Generating…':ready?'Generate replies →':'Loading model…';
  $('grammar').textContent=valid?grammarFor(data.keys):'Enter initials.';
  $('raw').textContent=promptFor(data);
}
function clearResults(){
  $('answers').replaceChildren();$('amount').textContent='';$('attempts').replaceChildren();
  $('message').textContent='';$('first').textContent=$('all').textContent='—';
}
$('form').oninput=()=>{clearResults();refresh()};
$('example').onclick=()=>{
  example=(example+1)%examples.length;
  [$('context').value,$('keys').value]=examples[example];
  $('said').value='';clearResults();refresh();
};
function status(text,cls=''){
  $('status').textContent=text;$('status').className='status '+cls;
}
function lock(value){
  busy=value;
  for(const id of ['context','keys','said','example'])$(id).disabled=value;
  refresh();
}
function fail(e){
  ready=false;lock(false);status('Unavailable','error');
  $('message').textContent=e.message||String(e);$('go').textContent='Reload to retry';
}
$('form').onsubmit=async event=>{
  event.preventDefault();
  if($('go').disabled)return;
  clearResults();lock(true);
  $('message').textContent='Running three attempts…';
  const finished=[];
  try{
    const result=await generate(input(),crypto.getRandomValues(new Uint32Array(1))[0]>>>1,item=>{
      finished.push(item);
      if(item.valid&&$('first').textContent==='—')$('first').textContent=seconds(item.ms);
      const seen=new Set();
      $('answers').replaceChildren();
      $('attempts').replaceChildren();
      for(const r of finished.slice().sort((a,b)=>a.i-b.i)){
        const key=r.text.toLowerCase().replace(/[^a-z0-9]/g,'');
        const duplicate=seen.has(key);
        const li=document.createElement('li');
        li.textContent=(r.i?'Sample '+r.i:'Greedy')+' · '+seconds(r.ms)+' · '+r.text+
          (!r.valid?' (excluded)':duplicate?' (repeat)':'');
        $('attempts').appendChild(li);
        if(!r.valid||duplicate)continue;
        seen.add(key);
        const answer=document.createElement('article'),num=document.createElement('b');
        num.textContent='0'+seen.size;answer.append(num,r.text);$('answers').appendChild(answer);
      }
      $('amount').textContent=seen.size+' distinct';
      $('message').textContent=finished.length+' of 3 complete';
    });
    $('all').textContent=seconds(result.ms);
    $('message').textContent=$('answers').childElementCount?'Check the meaning before using a reply.':'No complete matches. Try shorter initials.';
    lock(false);
  }catch(e){fail(e)}
};
async function start(){
  refresh();
  try{
    const info=await load(status);
    $('layers').textContent=info.offload;$('gpu').textContent=info.vendor+' · WebGPU';
    $('load').textContent=seconds(info.ms);
    ready=true;status('WebGPU ready','ready');refresh();
  }catch(e){fail(e)}
}
if(!new URLSearchParams(location.search).has('test'))start();
