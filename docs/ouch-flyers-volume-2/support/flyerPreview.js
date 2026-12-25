// OUCH, volume 2. Pass a fresh skeleton-safe menu clone, NEVER a live ragdoll.
// Run tick from the existing preview loop. Do not add a second render loop.
import * as THREE from 'three'
import {previewExpression} from './previewExpression.js'
export function makeFlyerPreview({model, clips, id, accessory=null}){
  const key=['zina-torque','ines-mare','ruby-encore'].indexOf(id)
  const mix=new THREE.AnimationMixer(model)
  const action=n=>mix.clipAction(THREE.AnimationClip.findByName(clips,n))
  const hand=model.getObjectByName('wristR')
  const head=model.getObjectByName('head')
  if(!hand||!head||key<0)throw Error('Incompatible volume 2 preview')
  const idle=action('Idle'), show=action('Showtime')
  const tmp=new THREE.Vector3(), h=new THREE.Vector3()
  let elapsed=0,disposed=false
  idle.play()
  show.setLoop(THREE.LoopOnce,1)
  const rest=()=>{show.stop();idle.reset().play();if(accessory)accessory.visible=false}
  mix.addEventListener('finished',rest)
  if(accessory){model.add(accessory);accessory.visible=false}
  function prop(t){
    accessory.visible=t>.18 && t<3.02
    if(!accessory.visible)return
    const ease=(a,b)=>THREE.MathUtils.smoothstep(t,a,b)
    const grow=ease(.18,.42)*(1-ease(2.72,3.02))
    accessory.scale.setScalar(grow)
    // Hand-space grip converted to model space so the full group can rotate or scale.
    hand.localToWorld(tmp.set(.028,-.068,.014))
    model.worldToLocal(tmp)
    if(key===0){
      accessory.rotation.set(.025,.07,.18+.65*ease(.8,1.21)-.71*ease(1.3,1.73)+.25*ease(1.92,2.3))
    }else if(key===1){
      tmp.x-=.075;tmp.y+=.025
      const air=ease(.88,1.71)*(1-ease(2.2,2.8))
      head.localToWorld(h.set(0,.267,.016));model.worldToLocal(h)
      tmp.lerp(h,air)
      tmp.y+=.15*Math.sin(air*Math.PI)
      tmp.x-=.13*Math.sin(air*Math.PI)
      accessory.rotation.set(0,.33+Math.PI*2*ease(.88,1.71),-.12*air)
    }else{
      accessory.rotation.set(-1.04,-.06,.08+.29*ease(1.44,1.68)-.39*ease(1.82,2.20))
    }
    accessory.position.copy(tmp)
    accessory.updateMatrixWorld(true)
  }
  return {
    perform(){
      if(disposed||show.isRunning())return false
      idle.stop();show.reset().play()
      return true
    },
    tick(dt,{paused=false,reducedMotion=false}={}){
      if(disposed||paused||!Number.isFinite(dt)||dt<0)return
      if(reducedMotion){if(show.isRunning())rest();idle.time=0}
      const delta=reducedMotion?0:Math.min(.1,dt)
      mix.update(delta);elapsed+=delta
      previewExpression(model,elapsed,{reducedMotion})
      if(accessory){
        if(show.isRunning())prop(show.time)
        else accessory.visible=false
      }
    },
    reset(){if(!disposed){rest();mix.update(0)}},
    dispose(){
      if(disposed)return
      disposed=true;mix.removeEventListener('finished',rest);mix.stopAllAction()
      mix.uncacheRoot(model);accessory?.removeFromParent()
    }
  }
}
