// Piper Faber PT-BR, quantized model via vozz 0.2.7 (Apache-2.0).
// Model and runtime credits: https://github.com/Pedro21062014/vozz
let enginePromise=null, running=false, pending=null;
const post=(id,kind,data={})=>self.postMessage({id,kind,...data});
async function engine(id){
 if(!enginePromise)enginePromise=(async()=>{
  post(id,'progress',{text:'Carregando motor Piper…'});
  // A Web Worker has no window/document: vozz would otherwise select Node.
  // Inject the browser runtime before Piper.carregar (documented API).
  const base='https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
  const mod=await import(base+'ort.min.mjs');
  const ort=mod.default?.InferenceSession?mod.default:mod;
  if(!ort.InferenceSession||!ort.Tensor)throw Error('Runtime ONNX Web inválido');
  ort.env.wasm.wasmPaths=base;
  ort.env.wasm.numThreads=1;
  ort.env.wasm.proxy=false;
  const {Piper}=await import('https://cdn.jsdelivr.net/npm/@pedrobef/vozz@0.2.7/src/piper.js');
  if(typeof Piper.usarRuntime!=='function')throw Error('Versão Piper incompatível');
  Piper.usarRuntime(ort);
  return Piper.carregar({dispositivo:'wasm',threads:1,cache:true,urlModelo:'https://cdn.jsdelivr.net/gh/Pedro21062014/vozz@main/pt_BR-faber-medium-uint8.onnx',urlConfig:'https://cdn.jsdelivr.net/gh/Pedro21062014/vozz@main/pt_BR-faber-medium-uint8.onnx.json',aoProgredir:p=>{
   const progress=Number(p.progresso);
   post(id,'progress',{text:p.status==='baixando'&&Number.isFinite(progress)?'Baixando voz leve · '+Math.round(progress*100)+'%':'Preparando Piper…'});
  }});
 })().catch(e=>{enginePromise=null;throw e});
 return enginePromise;
}
async function run(){
 if(running)return;running=true;
 try{while(pending){const job=pending;pending=null;const {id,text,speed}=job;
 try{const tts=await engine(id);if(pending)continue;
 post(id,'progress',{text:'Gerando áudio…'});
 const audio=await tts.falar(text,{velocidade:Math.max(.5,Math.min(2,Number(speed)||1)),maxFonemas:180});
 if(pending)continue;
 const raw=audio.paraWav();const wav=raw instanceof ArrayBuffer?raw:raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength);
 if(wav.byteLength<44)throw Error('Áudio inválido');
 self.postMessage({id,kind:'audio',wav},[wav]);
 }catch(e){post(id,'error',{message:e.message||String(e)})}
 }}finally{running=false;if(pending)run()}
}
self.onmessage=e=>{if(e.data.kind==='cancel'){pending=null;return}const {id,text,speed}=e.data;if(typeof text!=='string'||!text.trim())return;pending={id,text,speed};run()};