// masse.js – Außenmaße des Modells in mm.

import * as THREE from 'three';

/** Zahl mit einer Nachkommastelle und deutschem Komma, z. B. 42.35 → "42,4" */
export function inMm(zahl, stellen = 1) {
  return zahl.toFixed(stellen).replace('.', ',');
}

/**
 * Text wie "285,0 × 285,0 × 148,1 mm" (Breite × Tiefe × Höhe), nur für sichtbare Teile.
 */
export function aussenmasse(modell) {
  const gesamt = new THREE.Box3(); // wächst mit jedem Teil, bis alles hineinpasst
  for (const teil of modell.children) {
    if (!teil.visible) continue;
    // Kiste der Geometrie ohne Verschiebung: Die Explosionsansicht verändert die Maße also nicht
    if (!teil.geometry.boundingBox) teil.geometry.computeBoundingBox();
    gesamt.union(teil.geometry.boundingBox);
  }
  if (gesamt.isEmpty()) return '';

  const g = gesamt.getSize(new THREE.Vector3());
  // In Three.js: x = Breite, z = Tiefe, y = Höhe
  return `${inMm(g.x)} × ${inMm(g.z)} × ${inMm(g.y)} mm`;
}
