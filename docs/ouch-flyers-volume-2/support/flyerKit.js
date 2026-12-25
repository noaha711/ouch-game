// Three.js ES module for the existing OUCH loader. No new render loop or Rapier world.
// Accepts GLTFLoader results. Keep the original results cached and unmodified.
import {clone} from 'three/examples/jsm/utils/SkeletonUtils.js'
import {makeFlyerPreview} from './flyerPreview.js'
import {bindFlightDetails} from './bindFlightDetails.js'

const JOINTS = [
 'pelvis','torso','head','armUL','armLL','armUR','armLR','thighL','shinL','thighR','shinR',
 'footL','footR','wristL','wristR','indexL','middleL','ringL','littleL','thumbL',
 'indexR','middleR','ringR','littleR','thumbR'
]
// Call with a BASE MODEL glTF result, not its mesh node. Inês needs both primitives.
function instance(gltf,id){
  if(!gltf?.scene)throw Error('Load the complete flyer GLB first')
  const root=clone(gltf.scene),meshes=[]
  root.userData.characterId=id
  root.traverse(o=>{
    if(o.isSkinnedMesh){
      o.frustumCulled=false
      meshes.push(o)
    }
  })
  const skeleton=meshes[0]?.skeleton
  if(!skeleton || skeleton.bones.length!==JOINTS.length ||
    meshes.some(m=>m.skeleton.bones.length!==JOINTS.length ||
      JOINTS.some((n,i)=>m.skeleton.bones[i]?.name!==n ||
        m.skeleton.bones[i]!==skeleton.bones[i])))throw Error('Unexpected OUCH rig on '+id)
  const byName=Object.fromEntries(skeleton.bones.map(b=>[b.name,b]))
  let finished=false
  function dispose(){
    if(finished)return
    finished=true
    root.removeFromParent()
    // Never dispose geometry, textures or materials owned by the project cache.
    for(const s of new Set(meshes.map(m=>m.skeleton)))s.dispose()
  }
  root.updateMatrixWorld(true)
  return {id,root,meshes,skeleton,byName,dispose}
}
export function menuFlyer(id,gltf,propGltf=null){
  const a=instance(gltf,id)
  const c=makeFlyerPreview({
    model:a.root,clips:gltf.animations,id,accessory:propGltf?.scene?.clone()??null
  })
  return {...a,tick:c.tick,perform:c.perform,reset:c.reset,dispose(){c.dispose();a.dispose()}}
}
export function flightFlyer(id,gltf){
  const a=instance(gltf,id)
  const report=bindFlightDetails(a)
  if(report.skipped.length || report.linked.length!==14){
    a.dispose();throw Error('Unexpected secondary bone layout on '+id)
  }
  // Pass these 11 targets to the project's usual actor and replay sync in its existing space.
  return {...a,drivers:Object.fromEntries(JOINTS.slice(0,11).map(n=>[n,a.byName[n]]))}
}
