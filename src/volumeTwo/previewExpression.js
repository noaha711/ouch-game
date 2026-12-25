// Call from the existing preview update, after posing and before rendering.
// The code has no timer or render loop of its own. A WeakMap avoids pinning retired models.
const targets = new WeakMap()
function resolve(root) {
 const hits=[]
 root.traverse?.(mesh=>{
  const d=mesh.morphTargetDictionary, a=mesh.morphTargetInfluences
  if(!a || !d || !Number.isInteger(d.Blink) || !Number.isInteger(d.BrowLift))return
  hits.push([a,d.Blink,d.BrowLift])
 })
 targets.set(root,hits)
 return hits
}
export function previewExpression(model,seconds,{reducedMotion=false,paused=false}={}){
 if(!model || paused || !Number.isFinite(seconds))return
 const id=model.userData?.skinned?.id || model.userData?.characterId || model.name || ''
 const seed=[...id].reduce((s,c)=>(s*31+c.charCodeAt(0))%97,0)
 const r=(seconds+seed*.023)%(3.41+seed*.009)
 const blink=reducedMotion||r>.166?0:Math.pow(Math.max(0,Math.sin(Math.PI*r/.166)),1.38)
 const u=(seconds+seed*.014)%6.84
 const brow=reducedMotion||u<1.44||u>2.35?0:Math.sin((u-1.44)*Math.PI/.91)**2*(id==='riot-rex'?.97:.70)
 for (const [a,i,j] of targets.get(model)||resolve(model)){a[i]=blink;a[j]=brow}
}
