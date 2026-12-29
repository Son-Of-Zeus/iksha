import {Wllama} from '/runtime.js';

export function promptFor({context,said,keys}){
  return `You expand abbreviated typing for an eye-gaze keyboard.

Rules:
- Each key represents exactly one word.
- Each word must start with its corresponding initial.
- Preserve fully spelled words in their original positions.
- Use the conversation to infer the intended sentence.
- Return only the completed sentence.

Partner: ${context.trim()}${said?.trim()?'\nAlready said: '+said.trim():''}
Keys: ${keys.join(' ')}
Word count: ${keys.length}
Answer:`;
}
export function grammarFor(keys){
  if(!keys.length||!keys.every(k=>/^[a-z]$/.test(k)))throw Error('Enter English initials only.');
  return 'root ::= " "? '+keys.map(k=>'['+k+k.toUpperCase()+'] tail').join(' " " ')+
    '\ntail ::= [a-zA-Z0-9]* ("\'" [a-zA-Z0-9]+)* [.,!?;:-]?\n';
}
const MODEL_BYTES=1547741184;
const modelUrl=()=>new URL('/model.gguf',location.href).href;
let model;
export async function load(status){
  const start=performance.now();
  const gpu=await navigator.gpu?.requestAdapter();
  if (!gpu || gpu.info?.isFallbackAdapter || /swiftshader/i.test(gpu.info?.description)) throw Error('Hardware WebGPU unavailable. Use Chrome with graphics acceleration enabled.');
  const vendor=[gpu.info?.vendor,gpu.info?.architecture].filter(Boolean).join(' ');
  if(!WebAssembly.Suspending)throw Error('This browser lacks WebAssembly JSPI. Try current Chrome.');
  status('Reading local GGUF…');
  let offload;
  const log=(...args)=>{
    const msg=args.join(' ');
    const match=msg.match(/offloaded (\d+)\/(\d+) layers/i);
    if(match)offload=match[1]+'/'+match[2];
    if(/gpu|offload|error|fail/i.test(msg))console.debug(msg);
  };
  model=new Wllama({default:'/wllama.wasm'},{logger:{debug:log,log:log,info:log,warn:log,error:console.error},allowOffline:true});
  const url=modelUrl();
  let cached=(await model.modelManager.getModels()).find(m=>m.url===url);
  if(cached&&cached.size!==MODEL_BYTES){await cached.remove();cached=undefined}
  if(cached)status('Loading cached model…');
  await model.loadModelFromUrl(url,{
    useCache:true,
    progressCallback:({loaded,total})=>{
      if(total&&loaded<total)status('Reading local GGUF… '+Math.round(100*loaded/total)+'%');
      else status(cached?'Loading cached model…':'Loading WebGPU layers…');
    },
    n_ctx:1536,n_batch:512,n_ubatch:256,n_parallel:3,n_threads:2,n_gpu_layers:99,flash_attn:false,log_level:2
  });
  const stored=(await model.modelManager.getModels()).find(m=>m.url===url);
  if(!stored||stored.size!==MODEL_BYTES)throw Error('Incomplete model file.');
  if(!offload||offload.startsWith('0/'))throw Error('GPU offload could not be verified.');
  return {vendor,offload,ms:performance.now()-start};
}
export async function generate(input,seed=42,progress=()=>{}){
  const t=performance.now(), prompt=promptFor(input), grammar=grammarFor(input.keys);
  const attempts=await Promise.all([0,1,2].map(async i=>{
    const res=await model.createCompletion({prompt,grammar,temperature:i===0?0:.9,seed:seed+i,
      top_k:40,top_p:.95,min_p:0,repeat_penalty:1.05,repeat_last_n:512,
      cache_prompt:true,max_tokens:64,stream:false});
    const choice=res.choices[0],text=choice.text.trim();
    const words=text.toLowerCase().match(/[a-z0-9]+(?:['’][a-z0-9]+)*/g)||[];
    const valid=choice.finish_reason==='stop'&&words.length===input.keys.length&&words.every((w,j)=>w[0]===input.keys[j]);
    const item={i,text,valid,ms:performance.now()-t,finish:choice.finish_reason,tokens:res.usage?.completion_tokens};
    progress(item);
    return item;
  }));
  return {attempts,ms:performance.now()-t};
}
