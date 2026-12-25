// One resolved selection record for every preview surface (Gallery, Choose Your
// Flyer and the Store). Model id, idle profile, animation key, accessory
// attachment list and cue always travel together, so a new flyer can never
// inherit the previous flyer's idle, animation or sound.

export function flyerSelectionFor(character) {
  const id = character && character.id ? character.id : 'noah';
  const animation = character && character.animation ? character.animation : 'noah';
  const accessories = Array.isArray(character && character.costume) ? [...character.costume] : [];
  const accessorySockets = {};
  accessories.forEach((piece, index) => {
    accessorySockets[piece] = { attachment: 'skinned', order: index };
  });
  return {
    id,
    name: character && character.name ? character.name : 'NOAH',
    modelId: id,
    animationKey: animation,
    idleKey: animation,
    cue: character && character.cue
      ? { profile: character.cue.profile, pitch: character.cue.pitch }
      : { profile: 'casual', pitch: 1 },
    accessories,
    accessorySockets,
    palette: { ...((character && character.palette) || {}) },
    style: { ...((character && character.style) || {}) },
  };
}

/** Copy the resolved selection onto a built model's userData. */
export function stampFlyerSelection(model, selection, extra = {}) {
  if (!model) return model;
  const data = model.userData || (model.userData = {});
  data.flyerId = selection.id;
  data.modelId = selection.modelId;
  data.animationKey = selection.animationKey;
  data.idleKey = selection.idleKey;
  data.cue = selection.cue ? { ...selection.cue } : null;
  data.accessories = [...selection.accessories];
  data.accessorySockets = { ...selection.accessorySockets };
  Object.assign(data, extra);
  return model;
}
