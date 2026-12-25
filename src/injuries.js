// Fractures: which of the flyer's bones took a hit this launch, how bad it got, and
// what a hospital would charge to put him back together. Pure data, so the bill and
// the escalation rules can be tested without a physics world.
export const BONES = {
  head: { bone: 'skull', label: 'SKULL', factor: 1.6 },
  torso: { bone: 'ribs', label: 'RIBS', factor: 1.1 },
  pelvis: { bone: 'pelvis', label: 'PELVIS', factor: 1.3 },
  armUL: { bone: 'humerusL', label: 'L HUMERUS', factor: 1 },
  armUR: { bone: 'humerusR', label: 'R HUMERUS', factor: 1 },
  armLL: { bone: 'forearmL', label: 'L FOREARM', factor: 0.9 },
  armLR: { bone: 'forearmR', label: 'R FOREARM', factor: 0.9 },
  thighL: { bone: 'femurL', label: 'L FEMUR', factor: 1.25 },
  thighR: { bone: 'femurR', label: 'R FEMUR', factor: 1.25 },
  shinL: { bone: 'tibiaL', label: 'L TIBIA', factor: 0.9 },
  shinR: { bone: 'tibiaR', label: 'R TIBIA', factor: 0.9 },
};

// 1 = a crack, 2 = a fracture, 3 = shattered. Light knocks do not break bone.
export const SEVERITY = [
  null,
  { id: 'crack', label: 'CRACK', cost: 1150 },
  { id: 'fracture', label: 'FRACTURE', cost: 4900 },
  { id: 'shatter', label: 'SHATTERED', cost: 12800 },
];

const RANK_BY_TIER = { light: 0, medium: 1, heavy: 2, extreme: 3 };
export const AMBULANCE = 850;

export function createInjuries() {
  let hurt = new Map(); // bone id -> rank

  return {
    /** A hit on a part; returns the bone it broke, or null if the bone held. */
    hit(partName, tier) {
      const bone = BONES[partName];
      const rank = RANK_BY_TIER[tier] || 0;
      if (!bone || rank <= 0) return null;
      const before = (hurt.get(bone.bone) || {}).rank || 0;
      // a second break on the same bone makes the first one worse
      const after = Math.min(3, before ? Math.max(before, rank) + 1 : rank);
      hurt.set(bone.bone, { rank: after, label: bone.label, factor: bone.factor });
      return bone.bone;
    },

    reset() {
      hurt = new Map();
    },

    /** Worst first, ready for the results screen. */
    list() {
      return [...hurt.entries()]
        .map(([bone, h]) => ({
          bone,
          label: h.label,
          rank: h.rank,
          severity: SEVERITY[h.rank].label,
          cost: Math.round(SEVERITY[h.rank].cost * h.factor),
        }))
        .sort((a, b) => b.rank - a.rank || b.cost - a.cost);
    },

    count() {
      return hurt.size;
    },

    /** Every fracture at its price, before the ride to hospital. */
    subtotal() {
      let sum = 0;
      for (const h of hurt.values()) sum += Math.round(SEVERITY[h.rank].cost * h.factor);
      return sum;
    },

    /** The ride to hospital, charged once if any bone broke. */
    ambulance() {
      return hurt.size ? AMBULANCE : 0;
    },

    /** The bill: every fracture at its price, plus the ride to hospital if he needs one. */
    total() {
      return this.subtotal() + this.ambulance();
    },
  };
}
