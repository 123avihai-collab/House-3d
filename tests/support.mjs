// every electrical thing rests on something: the distance from every point, box and conduit to the nearest visible surface that is not electrical (Avihai 24.12.2026: "אין דבר כזה כבלים שרצים באוויר")
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url); let pw; try{pw=require('playwright')}catch{pw=require(require('child_process').execSync('npm root -g').toString().trim()+'/playwright')}
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.jpg':'image/jpeg','.png':'image/png'};
const srv=http.createServer((q,r)=>{const f=path.join(root,decodeURIComponent(q.url.split('?')[0]));fs.readFile(f,(e,b)=>{if(e){r.writeHead(404);r.end();return}r.writeHead(200,{'Content-Type':T[path.extname(f)]||'application/octet-stream'});r.end(b)})}).listen(0);
const b=await pw.chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:300,height:200}});p.on('pageerror',e=>console.log('PERR',String(e)));
await p.goto(`http://127.0.0.1:${srv.address().port}/index.html#open=last`); await p.waitForFunction(()=>window.__ready===true,null,{timeout:70000});
const on=(process.argv[2]&&process.argv[2][0]!=='-'?process.argv[2]:'').split(',').filter(Boolean)||[];
const res=await p.evaluate(async(on)=>{const T=await import(new URL('vendor/three/build/three.module.js',location.href)).catch(()=>import('three'));const a=__app;
 a.store.set({layers:{...a.store.get().layers,...Object.fromEntries(on.map(x=>[x,true]))}},{record:false});await new Promise(r=>setTimeout(r,1500));
 const vis=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true};
 // triangles of everything visible and not electrical into a grid of 0.5 m
 const G=new Map(),C=0.5,tri=[];const v=[new T.Vector3(),new T.Vector3(),new T.Vector3()],M=new T.Matrix4();
 for(const it of a.registry.items){const fan=/^מאוורר/.test((it.meta.name||'').split('· ')[1]||'');if((it.tags.system==='electrical'&&!fan)||it.tags.system==='environment'||(it.tags.system==='hvac'&&/עוגן|מוט/.test(it.meta.name||'')))continue;if(!vis(it.object))continue;it.object.updateWorldMatrix(true,true);
  it.object.traverse(o=>{if(!o.isMesh||!vis(o)||o.userData.annotation)return;const g=o.geometry,P=g.attributes.position,I=g.index,n=I?I.count:P.count,k=o.isInstancedMesh?o.count:1;if(n*k>3e6)return;
   for(let q=0;q<k;q++){if(o.isInstancedMesh){o.getMatrixAt(q,M);M.premultiply(o.matrixWorld)}else M.copy(o.matrixWorld);
   for(let i=0;i<n;i+=3){for(let j=0;j<3;j++)v[j].fromBufferAttribute(P,I?I.getX(i+j):i+j).applyMatrix4(M);const t=new T.Triangle(v[0].clone(),v[1].clone(),v[2].clone());const id=tri.push(t)-1;t.n=it.meta.name;t.own=fan?it.meta.id:null;
    const lo=['x','y','z'].map(c=>Math.floor((Math.min(v[0][c],v[1][c],v[2][c])-0.05)/C)),hi=['x','y','z'].map(c=>Math.floor((Math.max(v[0][c],v[1][c],v[2][c])+0.05)/C));if((hi[0]-lo[0]+1)*(hi[1]-lo[1]+1)*(hi[2]-lo[2]+1)>20000)continue;
    const bx=new T.Box3(),big=(hi[0]-lo[0])*(hi[1]-lo[1])*(hi[2]-lo[2])>0;for(let x=lo[0];x<=hi[0];x++)for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++){if(big||hi[0]-lo[0]+hi[1]-lo[1]+hi[2]-lo[2]>3){bx.min.set(x*C-.05,y*C-.05,z*C-.05);bx.max.set(x*C+C+.05,y*C+C+.05,z*C+C+.05);if(!bx.intersectsTriangle(t))continue}const h=x+'|'+y+'|'+z;let A=G.get(h);if(!A)G.set(h,A=[]);A.push(id)}}}})}
 const q=new T.Vector3(),near=(pt,own)=>{let d=9,n='';const c=[pt.x,pt.y,pt.z].map(x=>Math.floor(x/C)),seen=new Set();for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++)for(const i of G.get((c[0]+x)+'|'+(c[1]+y)+'|'+(c[2]+z))||[]){if(seen.has(i))continue;seen.add(i);if(own&&tri[i].own===own)continue;tri[i].closestPointToPoint(pt,q);const e=q.distanceTo(pt);if(e<d){d=e;n=tri[i].n}}return[d,n]};
 const out={pts:[],lines:{},tri:tri.length},D=a.data;
 for(const it of a.registry.items){if(it.tags.system!=='electrical')continue;const m=it.meta;if(!vis(it.object)||['elLine','elCastMark','elFeeder','elCable','elUnitFeeder','elTrench','elSand'].includes(m.kind))continue;it.object.updateWorldMatrix(true,true);const bx=new T.Box3().setFromObject(it.object);if(bx.isEmpty())continue;let best=[9,''];
  it.object.traverse(o=>{if(!o.isMesh||!vis(o))return;const P=o.geometry.attributes.position,s=Math.max(1,Math.floor(P.count/40));for(let i=0;i<P.count;i+=s){const e=near(new T.Vector3().fromBufferAttribute(P,i).applyMatrix4(o.matrixWorld),m.id);if(e[0]<best[0])best=e}});
  if(best[0]>0.03&&(best[1]||best[0]<9||!/Cove/.test(m.kind)))out.pts.push([+best[0].toFixed(2),m.kind,m.id,(m.name||'').slice(0,50),best[1].slice(0,30)])}
 for(const l of D.electricalCircuits.lines)for(const s of l.segs)if(!s.lead)for(let i=0;i+1<s.pts.length;i++){const A=a.coords.toLocal(...s.pts[i]),B=a.coords.toLocal(...s.pts[i+1]),n=Math.max(1,Math.ceil(A.distanceTo(B)/0.3));for(let j=0;j<n;j++){const w=A.clone().lerp(B,(j+.5)/n),e=near(w);if(e[0]>0.09){const k=s.kind+' '+s.floor;const o=out.lines[k]||=[0,0,{},''];const L=A.distanceTo(B)/n;o[0]+=L;o[1]=Math.max(o[1],+e[0].toFixed(2));o[2][l.id]=+((o[2][l.id]||0)+L).toFixed(1);if(e[0]===o[1]||!o[3])o[3]=s.pts[i].map(x=>+x.toFixed(2)).join()}}}
 return out},on);
// rests: what lies under the ground or the paving is hidden there; the cross beams of the fans are drawn with the electricity and carry the pergola lines
const HID=['garden','padCast','underGutter','paving','crossBeam','sleeve','wallPass'],LIM={point:0.08,line:0.2},IN=['elBoard','elRise'];   // inside a board the parts hang on its own frame
const bp=res.pts.filter(x=>x[0]>LIM.point&&!IN.includes(x[1])),bl=Object.entries(res.lines).filter(([k,o])=>!HID.includes(k.split(' ')[0])&&o[1]>LIM.line);
for(const x of bp)console.log('x in the air:',x.join(' | '));for(const[k,o]of bl)console.log('x in the air: line',k,o[0].toFixed(1)+' m','max',o[1],o[3],JSON.stringify(o[2]).slice(0,200));
if(process.argv.includes('-v')){for(const[k,o]of Object.entries(res.lines))console.log('  line',k,o[0].toFixed(1),'max',o[1],JSON.stringify(o[2]).slice(0,170))}
console.log(`support: ${res.tri} faces, in the air ${bp.length} points, ${bl.length} kinds of line`);
await b.close();srv.close();process.exit(bp.length||bl.length?1:0);
