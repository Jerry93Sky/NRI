import manifest from './art/materials/manifest.json' with { type: 'json' };

export const materials = manifest.materials;
const path = 'art/materials/';
const references = new Map(materials.map(material => [materialReference(material), material]));
const files = new Set(materials.flatMap(material => [path + material.file, path + material.thumbnail.file]));

export function materialReference(material) {
  return `${material.id}@${material.version}`;
}

export const findMaterial = reference => references.get(reference);

export function materialOptions(slot) {
  return Object.fromEntries(materials.filter(material => material.slots.includes(slot))
    .map(material => [materialReference(material), material.label]));
}

export const materialUrl = (file) => path + file;
export const isMaterialFile = file => files.has(file);
