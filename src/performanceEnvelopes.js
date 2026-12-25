// Measured animated envelopes for all 16 performances. Phase 6 re-measured every
// clip in studio.measurePerformance with overlap, finger contacts and revised
// choreography; boxes keep the union of the old and new extents.
// Measured once offline with studio.measurePerformance (skinned vertices in
// hero-root bind space, every 2nd vertex, 25 Hz over the clip plus the flyer's
// own idle), then used as constant camera-fit boxes so the camera never zooms
// per frame.  Coordinates are metres relative to the hero root; y = -0.96 is
// the sole/floor line.
export const PERFORMANCE_ENVELOPES = {
  noah: { xMin: -0.4666, xMax: 0.4237, yMin: -0.961, yMax: 0.854, zMin: -0.2864, zMax: 0.2986, floorY: -0.96, samples: 85, stepHz: 30, measured: '2026-12-21' },
  'riot-rex': { xMin: -0.5101, xMax: 0.5007, yMin: -0.9682, yMax: 1.1156, zMin: -0.9459, zMax: 1.0139, floorY: -0.96, samples: 109, stepHz: 30, measured: '2026-12-21' },
  'captain-catastrophe': { xMin: -0.65, xMax: 0.7171, yMin: -0.961, yMax: 1.003, zMin: -0.3962, zMax: 1.0062, floorY: -0.96, samples: 112, stepHz: 30, measured: '2026-12-21' },
  bonehead: { xMin: -0.4339, xMax: 0.4179, yMin: -0.95, yMax: 0.8289, zMin: -0.3877, zMax: 0.5739, floorY: -0.96, samples: 100, stepHz: 30, measured: '2026-12-21' },

  'nine-to-five': { xMin: -0.7158, xMax: 0.441, yMin: -0.96, yMax: 0.8343, zMin: -0.2538, zMax: 0.612, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  'vacation-disaster': { xMin: -0.5085, xMax: 0.5023, yMin: -0.959, yMax: 0.8242, zMin: -0.4329, zMax: 0.313, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  castaway: { xMin: -0.6394, xMax: 0.5754, yMin: -0.9561, yMax: 0.8473, zMin: -0.2395, zMax: 0.4182, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  'crash-nurse': { xMin: -0.3328, xMax: 0.4719, yMin: -0.958, yMax: 0.8837, zMin: -0.218, zMax: 0.6375, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },

  // Phase 7 — measured with studio.measurePerformance, 30 Hz, clip + own idle.
  'dusty-drifter': { xMin: -0.3879, xMax: 0.4872, yMin: -0.96, yMax: 0.8051, zMin: -0.3534, zMax: 0.3365, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  'jack-crash': { xMin: -0.536, xMax: 0.5107, yMin: -0.96, yMax: 0.8521, zMin: -0.278, zMax: 0.2892, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  'viper-vale': { xMin: -0.7752, xMax: 0.4746, yMin: -0.9709, yMax: 1.0878, zMin: -0.3359, zMax: 0.581, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  'jungle-jinx': { xMin: -0.4455, xMax: 0.5302, yMin: -0.96, yMax: 0.9071, zMin: -0.2256, zMax: 0.6864, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },

  // Phase 8 — measured with studio.measurePerformance, 30 Hz, clip + own idle.
  'emerald-ace': { xMin: -0.4786, xMax: 0.5477, yMin: -0.9605, yMax: 1.6165, zMin: -0.6829, zMax: 0.8786, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  'midnight-mercy': { xMin: -0.4016, xMax: 0.4279, yMin: -0.96, yMax: 0.8255, zMin: -0.4541, zMax: 0.3935, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  throttle: { xMin: -0.5847, xMax: 0.413, yMin: -0.96, yMax: 0.8277, zMin: -0.3718, zMax: 0.4292, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  'chrome-reaper': { xMin: -0.3903, xMax: 0.4217, yMin: -0.9717, yMax: 0.8646, zMin: -0.2934, zMax: 0.6299, floorY: -0.96, samples: 118, stepHz: 30, measured: '2026-12-21' },
  // Phase 9 — Marisol Vega (2.8 s act), measured with studio.measurePerformance, 30 Hz, clip + own idle.
  'marisol-vega': { xMin: -0.4853, xMax: 0.4062, yMin: -0.9589, yMax: 0.8723, zMin: -0.3398, zMax: 0.2326, floorY: -0.96, samples: 93, stepHz: 30, measured: '2026-12-22' },
  // Phase 05 — Vesper Hex (2.6 s act), offline measure with tools/phase9_envelope.mjs, 30 Hz, clip + own idle.
  'vesper-hex': { xMin: -0.4862, xMax: 0.3942, yMin: -0.9624, yMax: 0.8299, zMin: -0.2800, zMax: 0.2648, floorY: -0.96, samples: 88, stepHz: 30, measured: '2026-12-22' },
  // Phase 06 — Simone Sparks (2.5 s act), offline measure with tools/phase9_envelope.mjs, 30 Hz, clip + own idle.
  'simone-sparks': { xMin: -0.6149, xMax: 0.5944, yMin: -0.9608, yMax: 1.0295, zMin: -0.3216, zMax: 0.2837, floorY: -0.96, samples: 85, stepHz: 30, measured: '2026-12-22' },
};
