// For a fresh OUCH gameplay clone ONLY, before the first pose or replay registration.
// Keep the 11 direct Rapier targets in place. Link secondary joints to rigid
// drivers using inverse binds, once. No new bodies, tick loop or replay channels.
const links={
  jaw:'head', latch:'head', eyeL:'head',eyeR:'head',centerEye:'head',
  tie:'torso',bowtie:'torso',beads:'torso',radio:'torso',pack:'torso',
  pistonL:'torso',pistonR:'torso',coatL:'pelvis',coatR:'pelvis',
  watch:'armLL',mark1L:'armLL',mark2L:'armLL',shield:'torso',sword:'torso',
  map:'torso',mapFoldL:'torso',mapFoldR:'torso',crate:'pelvis'
}
for(const side of ['L','R']){
  links['foot'+side]='shin'+side
  for(const part of ['wrist','thumb','index','middle','ring','little'])links[part+side]='armL'+side
}
export function bindFlightDetails(actor) {
  const rig=actor?.skeleton || actor?.meshes?.[0]?.skeleton
  if(!rig?.bones || !rig.boneInverses)return {linked:[],skipped:[]}
  const byName=new Map(rig.bones.map((b,i)=>[b.name,i]))
  const linked=[],skipped=[]
  for(const [name,owner] of Object.entries(links)){
    const i=byName.get(name),j=byName.get(owner)
    if(i===undefined)continue
    const b=rig.bones[i], driver=rig.bones[j]
    if(driver && b.parent===driver) continue // already attached
    // The reviewed assets are flat siblings. Leave future authored hierarchies alone.
    if(!driver||!b.parent||b.parent!==driver.parent||!rig.boneInverses[i]||!rig.boneInverses[j]){
      skipped.push(name)
      continue
    }
    const relative=rig.boneInverses[i].clone().invert().premultiply(rig.boneInverses[j])
    if(!relative.elements.every(Number.isFinite)||Math.abs(relative.determinant())<1e-8){
      skipped.push(name)
      continue
    }
    driver.add(b)
    relative.decompose(b.position,b.quaternion,b.scale)
    if(name==='crate')b.scale.setScalar(.0001) // hidden preview prop
    b.updateMatrix()
    linked.push(name)
  }
  if(linked.length){
    actor.root?.updateMatrixWorld(true)
    for(const s of new Set([rig,...(actor.meshes||[]).map(m=>m.skeleton)]))s?.update()
  }
  return {linked,skipped}
}
