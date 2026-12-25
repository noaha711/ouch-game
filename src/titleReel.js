/* Phase 20 title reel: high-quality gameplay clips recorded from the real
   game at 1280x1280 and encoded to portrait, square and wide crops.
   Manifest data mirrors public/reel/manifest.json. */

export const REEL_VARIANTS = {
  "portrait": {
    "width": 720,
    "height": 1280,
    "bytes": 526463
  },
  "square": {
    "width": 1080,
    "height": 1080,
    "bytes": 793653
  },
  "wide": {
    "width": 1280,
    "height": 720,
    "bytes": 542984
  }
};

export const REEL_SHOTS = [
  {
    "id": "urban-launch",
    "label": "Urban launch",
    "scene": "Urban Jungle",
    "variants": {
      "portrait": {
        "src": "/reel/urban-launch-portrait.mp4",
        "poster": "/reel/urban-launch-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 596893,
        "duration": 3.0,
        "crop": "crop=720:1280:0:0"
      },
      "square": {
        "src": "/reel/urban-launch-square.mp4",
        "poster": "/reel/urban-launch-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 926084,
        "duration": 3.0,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/urban-launch-wide.mp4",
        "poster": "/reel/urban-launch-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 608812,
        "duration": 3.0,
        "crop": "crop=1280:720:0:80"
      }
    }
  },
  {
    "id": "splash-cannon",
    "label": "Pool cannon",
    "scene": "Splash World",
    "variants": {
      "portrait": {
        "src": "/reel/splash-cannon-portrait.mp4",
        "poster": "/reel/splash-cannon-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 515941,
        "duration": 2.75,
        "crop": "crop=720:1280:0:0"
      },
      "square": {
        "src": "/reel/splash-cannon-square.mp4",
        "poster": "/reel/splash-cannon-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 761495,
        "duration": 2.75,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/splash-cannon-wide.mp4",
        "poster": "/reel/splash-cannon-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 553855,
        "duration": 2.75,
        "crop": "crop=1280:720:0:80"
      }
    }
  },
  {
    "id": "theme-coaster",
    "label": "Loop coaster",
    "scene": "Theme Park",
    "variants": {
      "portrait": {
        "src": "/reel/theme-coaster-portrait.mp4",
        "poster": "/reel/theme-coaster-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 329219,
        "duration": 2.5,
        "crop": "crop=720:1280:20:0"
      },
      "square": {
        "src": "/reel/theme-coaster-square.mp4",
        "poster": "/reel/theme-coaster-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 375224,
        "duration": 2.5,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/theme-coaster-wide.mp4",
        "poster": "/reel/theme-coaster-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 378463,
        "duration": 2.5,
        "crop": "crop=1280:720:0:100"
      }
    }
  },
  {
    "id": "urban-crash",
    "label": "Urban crash",
    "scene": "Urban Jungle",
    "variants": {
      "portrait": {
        "src": "/reel/urban-crash-portrait.mp4",
        "poster": "/reel/urban-crash-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 550119,
        "duration": 2.71,
        "crop": "crop=720:1280:0:0"
      },
      "square": {
        "src": "/reel/urban-crash-square.mp4",
        "poster": "/reel/urban-crash-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 833174,
        "duration": 2.71,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/urban-crash-wide.mp4",
        "poster": "/reel/urban-crash-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 551022,
        "duration": 2.71,
        "crop": "crop=1280:720:0:80"
      }
    }
  },
  {
    "id": "splash-dunk",
    "label": "Pool dunk",
    "scene": "Splash World",
    "variants": {
      "portrait": {
        "src": "/reel/splash-dunk-portrait.mp4",
        "poster": "/reel/splash-dunk-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 466787,
        "duration": 2.5,
        "crop": "crop=720:1280:0:0"
      },
      "square": {
        "src": "/reel/splash-dunk-square.mp4",
        "poster": "/reel/splash-dunk-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 716611,
        "duration": 2.5,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/splash-dunk-wide.mp4",
        "poster": "/reel/splash-dunk-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 505241,
        "duration": 2.5,
        "crop": "crop=1280:720:0:80"
      }
    }
  },
  {
    "id": "theme-rides",
    "label": "Midway rides",
    "scene": "Theme Park",
    "variants": {
      "portrait": {
        "src": "/reel/theme-rides-portrait.mp4",
        "poster": "/reel/theme-rides-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 514730,
        "duration": 2.46,
        "crop": "crop=720:1280:120:0"
      },
      "square": {
        "src": "/reel/theme-rides-square.mp4",
        "poster": "/reel/theme-rides-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 770113,
        "duration": 2.46,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/theme-rides-wide.mp4",
        "poster": "/reel/theme-rides-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 502216,
        "duration": 2.46,
        "crop": "crop=1280:720:0:70"
      }
    }
  },
  {
    "id": "urban-blast",
    "label": "Urban blast",
    "scene": "Urban Jungle",
    "variants": {
      "portrait": {
        "src": "/reel/urban-blast-portrait.mp4",
        "poster": "/reel/urban-blast-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 586561,
        "duration": 3.0,
        "crop": "crop=720:1280:0:0"
      },
      "square": {
        "src": "/reel/urban-blast-square.mp4",
        "poster": "/reel/urban-blast-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 926454,
        "duration": 3.0,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/urban-blast-wide.mp4",
        "poster": "/reel/urban-blast-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 603386,
        "duration": 3.0,
        "crop": "crop=1280:720:0:80"
      }
    }
  },
  {
    "id": "park-water",
    "label": "Lazy river",
    "scene": "Splash World",
    "variants": {
      "portrait": {
        "src": "/reel/park-water-portrait.mp4",
        "poster": "/reel/park-water-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 549870,
        "duration": 2.88,
        "crop": "crop=720:1280:0:0"
      },
      "square": {
        "src": "/reel/park-water-square.mp4",
        "poster": "/reel/park-water-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 857632,
        "duration": 2.88,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/park-water-wide.mp4",
        "poster": "/reel/park-water-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 576995,
        "duration": 2.88,
        "crop": "crop=1280:720:0:80"
      }
    }
  },
  {
    "id": "urban-rampage",
    "label": "Urban rampage",
    "scene": "Urban Jungle",
    "variants": {
      "portrait": {
        "src": "/reel/urban-rampage-portrait.mp4",
        "poster": "/reel/urban-rampage-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 583242,
        "duration": 3.0,
        "crop": "crop=720:1280:0:0"
      },
      "square": {
        "src": "/reel/urban-rampage-square.mp4",
        "poster": "/reel/urban-rampage-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 897556,
        "duration": 3.0,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/urban-rampage-wide.mp4",
        "poster": "/reel/urban-rampage-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 600306,
        "duration": 3.0,
        "crop": "crop=1280:720:0:80"
      }
    }
  },
  {
    "id": "theme-dragon",
    "label": "Dragon fire",
    "scene": "Theme Park",
    "variants": {
      "portrait": {
        "src": "/reel/theme-dragon-portrait.mp4",
        "poster": "/reel/theme-dragon-portrait.jpg",
        "width": 720,
        "height": 1280,
        "bytes": 571272,
        "duration": 2.75,
        "crop": "crop=720:1280:0:0"
      },
      "square": {
        "src": "/reel/theme-dragon-square.mp4",
        "poster": "/reel/theme-dragon-square.jpg",
        "width": 1080,
        "height": 1080,
        "bytes": 872190,
        "duration": 2.75,
        "crop": "scale=1080:1080:flags=lanczos"
      },
      "wide": {
        "src": "/reel/theme-dragon-wide.mp4",
        "poster": "/reel/theme-dragon-wide.jpg",
        "width": 1280,
        "height": 720,
        "bytes": 549542,
        "duration": 2.75,
        "crop": "crop=1280:720:0:80"
      }
    }
  }
];

export function chooseReelVariant(rect, dpr = 1) {
  const width = Math.max(1, Number(rect && rect.width) || 1);
  const height = Math.max(1, Number(rect && rect.height) || 1);
  const ratio = width / height;
  const dprCap = Math.max(1, Math.min(2, Number(dpr) || 1));
  const neededPixels = width * height * dprCap * dprCap;
  let best = null;
  for (const [name, v] of Object.entries(REEL_VARIANTS)) {
    const pixels = v.width * v.height;
    const aspectError = Math.abs(Math.log((v.width / v.height) / ratio));
    const excess = Math.max(0, pixels - neededPixels) / pixels;
    const under = Math.max(0, neededPixels * 0.75 - pixels) / Math.max(1, neededPixels);
    const cost = aspectError * 3.2 + excess * 0.55 + under * 1.1;
    if (!best || cost < best.cost - 1e-9) {
      best = { name, width: v.width, height: v.height, pixels, bytes: v.bytes, cost, aspectError, excess, under };
    }
  }
  return { ...best, ratio: Math.round(ratio * 1000) / 1000, neededPixels: Math.round(neededPixels), dpr: dprCap };
}

export function reelAsset(shotId, variant) {
  const shot = REEL_SHOTS.find((s) => s.id === shotId);
  if (!shot) return null;
  const v = shot.variants[variant] || shot.variants.portrait;
  return { shot: shot.id, label: shot.label, scene: shot.scene, variant: shot.variants[variant] ? variant : 'portrait', ...v };
}
