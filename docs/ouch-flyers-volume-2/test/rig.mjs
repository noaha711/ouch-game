// Run with the game project as the working directory. No renderer or network needed.
import {readFileSync,readdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {createRequire} from 'node:module'
import {strict as assert} from 'node:assert'
import {bindFlightDetails} from '../support/bindFlightDetails.js'
const {Bone,Group,Skeleton,Matrix4,Vector3}=createRequire(resolve('package.json'))('three')
const dir=resolve(process.argv[2]||'public/models')
let n=0,checks=0
for(const file of readdirSync(dir).filter(f=>f.endsWith('-hero.glb'))){
 const buf=readFileSync(join(dir,file)),len=buf.readUInt32LE(12)
 const g=JSON.parse(buf.toString('utf8',20,len+20)),sk=g.skins[0]
 const bones=sk.joints.map(i=>{
  const node=g.nodes[i],b=new Bone()
  assert.ok(!node.rotation&&!node.matrix&&!node.scale&&!node.children,'Expected the reviewed flat skeleton')
  b.name=node.name
  b.position.fromArray(node.translation)
  return b
 })
 const root=new Group();root.add(...bones);root.updateMatrixWorld(true)
 const acc=g.accessors[sk.inverseBindMatrices],view=g.bufferViews[acc.bufferView]
 assert.equal(acc.componentType,5126);assert.equal(acc.type,'MAT4')
 const off=28+len+(view.byteOffset||0)+(acc.byteOffset||0)
 const inv=bones.map((_,i)=>new Matrix4().fromArray(Array.from({length:16},(_,j)=>buf.readFloatLE(off+i*(view.byteStride||64)+j*4))))
 const skeleton=new Skeleton(bones,inv), actor={root,skeleton}
 const old=bones.map(b=>b.matrixWorld.clone())
 const a=bindFlightDetails(actor)
 assert.equal(a.skipped.length,0)
 assert.equal(a.linked.length,bones.length-11)
 assert.equal(bindFlightDetails(actor).linked.length,0)
 for(let i=0;i<bones.length;i++)if(bones[i].name!=='crate')assert.ok(old[i].elements.every((e,j)=>Math.abs(e-bones[i].matrixWorld.elements[j])<1e-5))
 for(let i=0;i<20;i++){
  for(const b of bones.slice(0,11)){
   b.position.set(i*1.4,Math.cos(i)*5,-6+i)
   b.rotation.set(.36*i,.73*i,.06*i)
  }
  root.updateMatrixWorld(true)
  for(const side of ['L','R']){
   const foot=root.getObjectByName('foot'+side),shin=root.getObjectByName('shin'+side)
   assert.equal(foot.parent,shin)
   const target=new Vector3(0,-.19,0).applyMatrix4(shin.matrixWorld)
   assert.ok(target.distanceTo(foot.getWorldPosition(new Vector3()))<1e-5)
   checks++
  }
 }
 n++
}
assert.ok(n>0,'No -hero.glb files found')
console.log('PASS',n,'models',checks,'ankle checks')
