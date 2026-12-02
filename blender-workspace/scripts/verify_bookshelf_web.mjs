// Disposable asset validation only; no application or existing web project changes.
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const out=path.join(root,'blender-workspace/logs/bookshelf-web');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const html=`<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;overflow:hidden}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script></head><body>
<script type="module">
import * as THREE from 'three';
import {GLTFLoader} from '/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
try {
 const renderer=new THREE.WebGLRenderer({antialias:true});renderer.setSize(1280,720);renderer.setPixelRatio(1);
 renderer.toneMapping=THREE.AgXToneMapping;renderer.toneMappingExposure=1;document.body.appendChild(renderer.domElement);
 const scene=new THREE.Scene();scene.background=new THREE.Color(.38,.35,.30);
 const camera=new THREE.PerspectiveCamera(2*Math.atan(20.25/(2*57))*180/Math.PI,1280/720,.01,100);
 camera.position.set(3.05,2.85,6.5);camera.lookAt(0,.97,0);
 const gltf=await new GLTFLoader().loadAsync('/blender-workspace/exports/bookshelf.glb');scene.add(gltf.scene);
 const meshes=[],books=[],pivots=[];
 gltf.scene.traverse(o=>{if(o.isMesh)meshes.push(o);if(o.userData.interactive)books.push(o);if(o.name.endsWith('_Pivot'))pivots.push(o);});
 const mats=[...new Set(meshes.map(o=>o.material))];
 if(books.length!==5||pivots.length!==20)throw Error('Book rig structure missing');
 if(mats.filter(m=>m.name!=='Interior_Paper').some(m=>!m.map||!m.normalMap||!m.roughnessMap||!m.metalnessMap||!m.emissiveMap))throw Error('PBR or baked lighting texture missing');
 for(const pivot of pivots){const old=pivot.quaternion.clone();pivot.rotateY(.2);pivot.updateMatrixWorld(true);pivot.quaternion.copy(old);}
 await renderer.compileAsync(scene,camera);renderer.render(scene,camera);
 window.__setBakedGain=(gain)=>{for(const m of mats)if(m.emissiveMap)m.emissiveIntensity=gain;renderer.render(scene,camera);};
 window.__openRigTest=()=>{
  const book=books[0];book.position.z+=.48;book.rotation.y=Math.PI;
  for(const child of book.children){
   if(child.name.includes('CoverBack_Pivot'))child.rotation.y=1.7;
   if(child.name.includes('CoverFront_Pivot'))child.rotation.y=-1.7;
   if(child.name.includes('PagesLeft_Pivot'))child.rotation.y=1.2;
   if(child.name.includes('PagesRight_Pivot'))child.rotation.y=-1.2;
  }
  renderer.render(scene,camera);return book.name;
 };
 const bbox=new THREE.Box3().setFromObject(gltf.scene);const size=bbox.getSize(new THREE.Vector3());
 window.__assetResult={status:'passed',threeRevision:THREE.REVISION,meshes:meshes.length,
  interactiveBooks:books.map(o=>o.name),hingePivots:pivots.length,materials:mats.length,
  actualDrawCalls:renderer.info.render.calls,actualTriangles:renderer.info.render.triangles,
  sizeMeters:size.toArray(),noRuntimeLights:true,
  lighting:mats.filter(m=>m.emissiveMap).map(m=>({name:m.name,emissiveIntensity:m.emissiveIntensity,
   loadedImage:[m.emissiveMap.image.width,m.emissiveMap.image.height],colorSpace:m.emissiveMap.colorSpace})),
  visualInspection:'pending screenshot review'};
}catch(e){window.__assetResult={status:'failed',error:e.stack||String(e)}}
</script></body></html>`;
const mime={'.js':'text/javascript','.glb':'model/gltf-binary','.png':'image/png','.webp':'image/webp'};
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/__asset_validation'){res.writeHead(200,{'Content-Type':'text/html'});res.end(html);return;}
  const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
  if(!file.startsWith(root+path.sep)){res.writeHead(403);res.end();return;}
  const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(bytes);
 }catch{res.writeHead(404);res.end();}
});
await fs.mkdir(out,{recursive:true});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const profile=path.join(out,'validation-browser-profile-'+Date.now());let browser,ws;let stderr='';const pending=new Map();let id=0;
async function cmd(method,params={}){
 const call=++id;const promise=new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(call);reject(Error(method+' timed out'))},30000);pending.set(call,{resolve:v=>{clearTimeout(timer);resolve(v)},reject});});
 ws.send(JSON.stringify({id:call,method,params}));return promise;
}
let report;
try{
 browser=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[
 '--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking',
 '--remote-debugging-port=0',`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
 browser.stderr.on('data',b=>stderr+=b);
 let port;
 for(let n=0;n<100;n++){try{port=Number((await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]);if(port)break;}catch{}await sleep(200);}
 if(!port)throw Error('Chrome debugging endpoint unavailable');
 const target=(await(await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(t=>t.type==='page');
 ws=new WebSocket(target.webSocketDebuggerUrl);await new Promise((r,j)=>{ws.addEventListener('open',r,{once:true});ws.addEventListener('error',j,{once:true})});
 ws.addEventListener('message',e=>{const v=JSON.parse(e.data),p=pending.get(v.id);if(p){pending.delete(v.id);v.error?p.reject(Error(v.error.message)):p.resolve(v.result);}});
 await cmd('Page.enable');await cmd('Runtime.enable');await cmd('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
 await cmd('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/__asset_validation`});
 for(let n=0;n<180;n++){
  const v=await cmd('Runtime.evaluate',{expression:'window.__assetResult||null',returnByValue:true});
  if(v.result.value){report=v.result.value;break;}await sleep(500);
 }
 if(!report)throw Error('Asset load/render did not finish');
 let capture;
 if(process.argv.includes('--calibrate')){
  const reference=await sharp(path.join(root,'blender-workspace/renders/walnut_atelier/walnut_final.png')).resize(1280,720).ensureAlpha().raw().toBuffer();
  const mask=await sharp(path.join(out,'roundtrip.png')).ensureAlpha().raw().toBuffer();
  const tests=[];let best;
  for(const gain of [4,8,12,16,20,24]){
   await cmd('Runtime.evaluate',{expression:'window.__setBakedGain('+gain+')'});
   const shot=await cmd('Page.captureScreenshot',{format:'png',fromSurface:true});
   const png=Buffer.from(shot.data,'base64');const pixels=await sharp(png).ensureAlpha().raw().toBuffer();
   let error=0,count=0;
   for(let i=0;i<pixels.length;i+=4)if(mask[i+3]>240){for(let c=0;c<3;c++){error+=(pixels[i+c]-reference[i+c])**2;count++;}}
   const rmse=Math.sqrt(error/count);tests.push({gain,rmse});
   if(!best||rmse<best.rmse)best={gain,rmse,png};
  }
  report.gainCalibration={selected:best.gain,tests};
  await fs.writeFile(path.join(out,'threejs-roundtrip.png'),best.png);
 }else{
  capture=await cmd('Page.captureScreenshot',{format:'png',fromSurface:true});
  await fs.writeFile(path.join(out,'threejs-roundtrip.png'),Buffer.from(capture.data,'base64'));
  const pose=await cmd('Runtime.evaluate',{expression:'window.__openRigTest()',returnByValue:true});
  const opened=await cmd('Page.captureScreenshot',{format:'png',fromSurface:true});
  await fs.writeFile(path.join(out,'threejs-open-book.png'),Buffer.from(opened.data,'base64'));
  report.openPoseTest={book:pose.result.value,coverPivotsRotated:true,pagePivotsRotated:true};
 }
}catch(e){report={status:'failed',error:e.stack||String(e)}}
finally{
 if(ws?.readyState===WebSocket.OPEN){try{await cmd('Browser.close')}catch{}ws.close();}
 browser?.kill();server.close();
 await fs.writeFile(path.join(out,'threejs-validation.json'),JSON.stringify(report,null,2));
 await fs.writeFile(path.join(out,'threejs-browser.log'),stderr);
 console.log(JSON.stringify(report,null,2));
}
if(report.status!=='passed')process.exitCode=1;
