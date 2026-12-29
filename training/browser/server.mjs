import http from 'node:http';
import { createReadStream,statSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { Readable } from 'node:stream';
const port=4179;
const MODEL_URL='https://huggingface.co/Son-Of-Zeus/iksha-local/resolve/main/iksha-en-Q4_K_M.gguf';
const routes = new Map(Object.entries({
  '/':'index.html','/app.js':'app.js','/style.css':'style.css','/engine.js':'engine.js',
  '/runtime.js':'node_modules/@wllama/wllama/esm/index.js',
  '/wllama.wasm':'node_modules/@wllama/wllama/esm/wasm/wllama.wasm'
}));
const pageHeaders={
  'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
  'Cross-Origin-Resource-Policy':'same-origin','Cache-Control':'no-store',
  'Content-Security-Policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob:; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'"
};
http.createServer(async (req,res)=>{
  const path=req.url.split('?')[0];
  if(!['GET','HEAD'].includes(req.method)|| !['127.0.0.1:'+port,'localhost:'+port].includes(req.headers.host)|| !(path==='/model.gguf'||routes.has(path))){
    res.writeHead(404).end();return;
  }
  if(path==='/model.gguf'){
    try{
      const upstream=await fetch(MODEL_URL,{method:req.method,redirect:'follow'});
      if(!upstream.ok){res.writeHead(502).end();return}
      const headers={...pageHeaders,'Content-Type':'application/octet-stream'};
      const length=upstream.headers.get('content-length');
      if(length)headers['Content-Length']=length;
      res.writeHead(200,headers);
      if(req.method==='HEAD'||!upstream.body){res.end();return}
      pipeline(Readable.fromWeb(upstream.body),res,()=>{});
    }catch{
      res.writeHead(502).end();
    }
    return;
  }
  const file=new URL(routes.get(path),import.meta.url);
  const stat=statSync(file,{throwIfNoEntry:false});
  if(!stat){res.writeHead(404).end();return}
  const mime={html:'text/html',js:'text/javascript',css:'text/css',wasm:'application/wasm'};
  res.writeHead(200,{...pageHeaders,'Content-Type':mime[file.pathname.split('.').pop()],'Content-Length':stat.size});
  if(req.method==='HEAD')res.end();else pipeline(createReadStream(file),res,()=>{});
}).listen(port,'127.0.0.1',()=>console.log('Iksha on http://127.0.0.1:'+port));
