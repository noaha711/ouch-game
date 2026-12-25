// OUCH, volume 2. Pass a fresh skeleton-safe menu clone, NEVER a live ragdoll.
// Run tick from the existing preview loop. Do not add a second render loop.
import * as THREE from 'three'
import {previewExpression} from './previewExpression.js'
import {volumeTwoModelFor} from '../volumeTwo.js'
export function makeFlyerPreview({model, clips, id, accessory: accessoryArg=null}){
  let accessory=accessoryArg
  // Other flyers reuse a supplied Volume 2 model, so map the flyer id first.
  const modelId=volumeTwoModelFor(id) || id
  // Future GLB flyers use their own id (not one of the three supplied models):
  // they still get Idle/Showtime and the hand prop with the generic grip move.
  const modelKeys=['zina-torque','ines-mare','ruby-encore']
  const key=modelKeys.indexOf(modelId)
  const choreo=key<0?0:key
  const list=Array.isArray(clips)?clips:[]
  const hand=model&&model.getObjectByName('wristR')
  const head=model&&model.getObjectByName('head')
  const idleClip=THREE.AnimationClip.findByName(list,'Idle')
  const showClip=THREE.AnimationClip.findByName(list,'Showtime')
  if(!hand||!head||!idleClip||!showClip||!(idleClip.duration>0)||!(showClip.duration>0))throw Error('Incompatible volume 2 preview')
  const mix=new THREE.AnimationMixer(model)
  let idle=null,show=null
  try{
    idle=mix.clipAction(idleClip)
    show=mix.clipAction(showClip)
  }catch(err){
    try{mix.stopAllAction();mix.uncacheRoot(model)}catch(e){}
    if(accessory)accessory.removeFromParent()
    throw err
  }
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
    if(choreo===0){
      accessory.rotation.set(.025,.07,.18+.65*ease(.8,1.21)-.71*ease(1.3,1.73)+.25*ease(1.92,2.3))
    }else if(choreo===1){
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
    /** Swap the menu prop in later (on-demand load finished after the model). */
    setAccessory(node){
      if(disposed){if(node)node.removeFromParent?.();return false}
      if(accessory)accessory.removeFromParent()
      accessory=node||null
      if(!accessory)return false
      model.add(accessory);accessory.visible=false
      return true
    },
    dispose(){
      if(disposed)return
      disposed=true;mix.removeEventListener('finished',rest);mix.stopAllAction()
      mix.uncacheRoot(model);accessory?.removeFromParent();accessory=null
    }
  }
}
