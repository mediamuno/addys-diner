// Folio Kokoro — browser-local neural inference. Model Apache-2.0;
// Transformers.js https://github.com/huggingface/transformers.js
// ephone (GPL-3.0) source: https://github.com/sjmik/ephone-js
// Model and voice weights: https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX
const MODEL='onnx-community/Kokoro-82M-v1.0-ONNX';
const ROOT='https://huggingface.co/'+MODEL+'/resolve/main/';
let runtime, model, tokenizer, phone, backend, queue=Promise.resolve();
const voices=new Map();
function progress(id,text){self.postMessage({id,kind:'progress',text})}
async function load(id){
 if(model&&tokenizer&&phone)return;
 progress(id,'Carregando bibliotecas de voz…');
 if(!runtime)runtime=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/transformers.min.js');
 if(!phone){const m=await import('https://esm.sh/ephone');phone=await m.default(m.roa);phone.setVoice('pt-BR')}
 const {StyleTextToSpeech2Model,AutoTokenizer,env}=runtime;
 env.allowLocalModels=false;env.useBrowserCache=true;
 if(env.backends?.onnx?.wasm){env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.proxy=false}
 const report=p=>{if(p.status==='progress'&&Number.isFinite(p.progress))progress(id,'Carregando '+(p.file||'Kokoro')+' · '+Math.round(p.progress)+'%');else if(p.status==='initiate')progress(id,'Preparando modelo neural…')};
 if(!tokenizer)tokenizer=await AutoTokenizer.from_pretrained(MODEL,{progress_callback:report});
 if(!model){backend='wasm';if(self.navigator?.gpu){try{if(await navigator.gpu.requestAdapter()){backend='webgpu';model=await StyleTextToSpeech2Model.from_pretrained(MODEL,{dtype:'fp32',device:'webgpu',progress_callback:report})}}catch{model=null;backend='wasm'}}
 if(!model)model=await StyleTextToSpeech2Model.from_pretrained(MODEL,{dtype:'q8',device:'wasm',progress_callback:report})}
 progress(id,'Kokoro pronto · '+backend.toUpperCase());
}
async function getVoice(voice){if(!voices.has(voice)){const r=await fetch(ROOT+'voices/'+voice+'.bin');if(!r.ok)throw Error('Voz indisponível: '+r.status);const v=new Float32Array(await r.arrayBuffer());if(v.length<256)throw Error('Arquivo de voz inválido');voices.set(voice,v)}return voices.get(voice)}
function split(text){const a=[];let p=0;while(p<text.length){let end=Math.min(p+160,text.length);if(end<text.length){const s=text.slice(p,end),i=Math.max(s.lastIndexOf('. '),s.lastIndexOf('! '),s.lastIndexOf('? '),s.lastIndexOf('; '),s.lastIndexOf('\n'));if(i>25)end=p+i+1;else if(s.lastIndexOf(' ')>20)end=p+s.lastIndexOf(' ')}if(/[\uD800-\uDBFF]/.test(text[end-1])&&end<text.length)end--;const t=text.slice(p,end).trim();if(t)a.push(t);p=end}return a}
async function synthesize(text,voice,speed,id){await load(id);const style=await getVoice(voice),{Tensor}=runtime;const pieces=[];let length=0;const parts=split(text);
 for(let i=0;i<parts.length;i++){progress(id,'Gerando áudio neural · '+(i+1)+'/'+parts.length);let ipa=phone.textToIpa(parts[i]).replace(/\u200d/g,'').replace(/ɡ/g,'g').trim();if(!ipa)continue;
 const {input_ids}=tokenizer(ipa,{truncation:false});const n=input_ids.dims.at(-1);if(n>512)throw Error('Trecho fonético longo demais');const offset=256*Math.min(Math.max(n-2,0),509);const v=style.slice(offset,offset+256);if(v.length!==256)throw Error('Estilo de voz inválido');
 const {waveform}=await model({input_ids,style:new Tensor('float32',v,[1,256]),speed:new Tensor('float32',[speed],[1])});const pcm=Float32Array.from(waveform.data);pieces.push(pcm);length+=pcm.length;
 if(i<parts.length-1){const gap=new Float32Array(2400);pieces.push(gap);length+=gap.length}}
 if(!length)throw Error('Nenhum áudio gerado');const out=new Float32Array(length);let pos=0;for(const p of pieces){out.set(p,pos);pos+=p.length}return out;
}
self.onmessage=e=>{const {id,text,voice,speed}=e.data;if(!['pf_dora','pm_alex','pm_santa'].includes(voice))return;queue=queue.then(async()=>{try{const pcm=await synthesize(String(text),voice,Math.max(.5,Math.min(2,Number(speed)||1)),id);self.postMessage({id,kind:'audio',pcm,rate:24000},[pcm.buffer])}catch(err){self.postMessage({id,kind:'error',message:err.message||String(err)})}})};
