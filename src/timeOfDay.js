// Time of day is fixed by the level, not chosen by the player and not cycled.
// URBAN JUNGLE and SPLASHWORLD stay in daylight; THEME PARK stays in its own
// night look. The level's built look is captured once as `base`, so day levels
// keep exactly the scene they were built with.

/** One fixed time of day for each level. Daily Launch has its own arena lights. */
export const LEVEL_TIME = {
  downtown: 'day',
  waterpark: 'day',
  themepark: 'night',
  daily: 'day',
};

export function timeForLevel(levelId) {
  return LEVEL_TIME[levelId] || 'day';
}

const DAY_THEME = {
  bg: 0xb8d6e8,
  fogColor: 0xd3e5f1,
  fogNear: 105,
  fogFar: 520,
  hemiSky: 0xdff1ff,
  hemiGround: 0x747c5c,
  hemiIntensity: 1.55,
  keyColor: 0xfff2d9,
  keyIntensity: 3.15,
  rimColor: 0xa6c3dd,
  rimIntensity: 0.72,
  skyTint: 0xffffff,
  lamp: 0,
  nightSky: false,
};

const NIGHT = {
  bg: 0x0b1226,
  fogColor: 0x0b1226,
  fogNear: 100,
  fogFar: 460,
  hemiSky: 0x33487f,
  hemiGround: 0x101422,
  hemiIntensity: 1.15,
  keyColor: 0xb2c8ff,
  keyIntensity: 2.0,
  rimColor: 0x5468a8,
  rimIntensity: 0.5,
  skyTint: 0x26355c,
  lamp: 26,
  nightSky: true,
};

/**
 * The full look for one time of day.
 * `base` is the level's own day look, captured before any change.
 * The theme park was built as a night park, so its night keeps the park's
 * own sky dome, stars and moon; every other case is a palette over the day.
 */
export function presetFor(time, { isTheme = false, base = null } = {}) {
  if (time !== 'night') {
    if (isTheme) return { ...DAY_THEME };
    return { ...(base || DAY_THEME), nightSky: false };
  }
  if (isTheme) return { ...NIGHT, nightSky: true };
  return { ...NIGHT, nightSky: false };
}

/**
 * Lay a palette over a built scene. `ctx` holds the live objects.
 */
export function applyTimeOfDay(ctx, time) {
  if (!ctx || !ctx.scene) return;
  const preset = presetFor(time, { isTheme: !!ctx.isTheme, base: ctx.base });
  const { scene, heli, keyLight, rim, heroLamp } = ctx;

  if (scene.background && scene.background.setHex) scene.background.setHex(preset.bg);
  if (scene.fog) {
    scene.fog.color.setHex(preset.fogColor);
    scene.fog.near = preset.fogNear;
    scene.fog.far = preset.fogFar;
  }
  if (heli) {
    heli.color.setHex(preset.hemiSky);
    heli.groundColor.setHex(preset.hemiGround);
    heli.intensity = preset.hemiIntensity;
  }
  if (keyLight) {
    keyLight.color.setHex(preset.keyColor);
    keyLight.intensity = preset.keyIntensity;
  }
  if (rim) {
    rim.color.setHex(preset.rimColor);
    rim.intensity = preset.rimIntensity;
  }
  if (heroLamp) {
    heroLamp.intensity = preset.lamp;
    heroLamp.visible = preset.lamp > 0;
  }

  // the day sky dome (street and water park): white in the day
  if (!ctx.isTheme) {
    const sky = scene.getObjectByName && scene.getObjectByName('day-sky');
    if (sky && sky.material && sky.material.color) sky.material.color.setHex(preset.skyTint);
  }

  // the theme park's own night sky, stars and moon
  if (ctx.isTheme) {
    for (const name of ['night-sky', 'stars', 'moon', 'moon-halo']) {
      const obj = scene.getObjectByName && scene.getObjectByName(name);
      if (obj) obj.visible = preset.nightSky;
    }
  }
}
