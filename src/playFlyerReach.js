// Measured animated reach for Play -> Choose Your Flyer camera framing.
// Filled from the live skinned hero with screens.performanceReach('roster',
// { hz: 30, stride: 2, idleSamples: 24 }): every pose of the whole routine
// plus the flyer's own idle, in hero-root bind space (model.position is
// y = 0.86). Unlike the box-union PERFORMANCE_ENVELOPES, `r` is the real
// radial reach around the model's turn axis, so a flyer can use more of the
// stage while every turn still stays inside the safe rectangle.
export const PLAY_FLYER_REACH = {
  noah: { r: 0.48, yMin: -0.961, yMax: 0.795 },
  'nine-to-five': { r: 0.805, yMin: -0.96, yMax: 0.834 },
  'vacation-disaster': { r: 0.559, yMin: -0.959, yMax: 0.824 },
  castaway: { r: 0.668, yMin: -0.956, yMax: 0.847 },
  'crash-nurse': { r: 0.544, yMin: -0.958, yMax: 0.884 },
  'dusty-drifter': { r: 0.499, yMin: -0.96, yMax: 0.805 },
  'jack-crash': { r: 0.538, yMin: -0.96, yMax: 0.852 },
  'captain-catastrophe': { r: 1.007, yMin: -0.961, yMax: 1.003 },
  'viper-vale': { r: 0.776, yMin: -0.966, yMax: 1.088 },
  'jungle-jinx': { r: 0.774, yMin: -0.96, yMax: 0.907 },
  'emerald-ace': { r: 0.935, yMin: -0.96, yMax: 1.617 },
  'midnight-mercy': { r: 0.516, yMin: -0.96, yMax: 0.826 },
  'riot-rex': { r: 1.014, yMin: -0.966, yMax: 1.116 },
  throttle: { r: 0.624, yMin: -0.96, yMax: 0.828 },
  bonehead: { r: 0.573, yMin: -0.95, yMax: 0.827 },
  'chrome-reaper': { r: 0.655, yMin: -0.923, yMax: 0.821 },
  'marisol-vega': { r: 0.501, yMin: -0.959, yMax: 0.872 },
  'vesper-hex': { r: 0.502, yMin: -0.962, yMax: 0.830 },
  'simone-sparks': { r: 0.615, yMin: -0.961, yMax: 1.030 },
  // Volume 2: measured from the supplied models' Idle and Showtime poses.
  'zina-torque': { r: 0.73, yMin: -0.96, yMax: 0.95 },
  'ines-mare': { r: 0.76, yMin: -0.96, yMax: 0.93 },
  'ruby-encore': { r: 0.70, yMin: -0.96, yMax: 0.96 },
};
