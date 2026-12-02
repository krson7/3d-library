import sharp from 'sharp';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const a=await sharp(path.join(root,'renders/walnut_atelier/walnut_final.png')).resize(1280,720).ensureAlpha().raw().toBuffer();
const b=await sharp(path.join(root,'logs/bookshelf-web/roundtrip.png')).ensureAlpha().raw().toBuffer();
const ratios=[];
for(let i=0;i<b.length;i+=4){
 if(b[i+3]<240)continue;
 const l=(v)=>.2126*(v[i]/255)**2.2+.7152*(v[i+1]/255)**2.2+.0722*(v[i+2]/255)**2.2;
 const x=l(a),y=l(b);if(y>.025&&y<.6&&x<.8)ratios.push(x/y);
}
ratios.sort((a,b)=>a-b);
const report={medianDisplayLinearRatio:ratios[Math.floor(ratios.length/2)],samples:ratios.length};
await fs.writeFile(path.join(root,'logs/bookshelf-web/brightness-comparison.json'),JSON.stringify(report,null,2));
console.log(report);
