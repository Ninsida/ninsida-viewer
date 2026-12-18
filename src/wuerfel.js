// wuerfel.js – Unser erstes 3D-Objekt: ein Testwürfel.
// Ab Phase 1 ersetzen wir ihn durch echte STL-Modelle.

import * as THREE from 'three';

/**
 * Erzeugt einen Würfel mit der angegebenen Kantenlänge in mm.
 */
export function erstelleWuerfel(kantenlaenge = 30) {
  // GEOMETRIE = die Form (Ecken und Flächen)
  const geometrie = new THREE.BoxGeometry(kantenlaenge, kantenlaenge, kantenlaenge);

  // MATERIAL = das Aussehen der Oberfläche (Farbe, Glanz).
  // MeshStandardMaterial reagiert realistisch auf Licht.
  const material = new THREE.MeshStandardMaterial({
    color: '#ff7a1a', // Ninsida-Orange
    roughness: 0.6, // 0 = spiegelglatt, 1 = ganz matt (wie PLA eher matt)
  });

  // MESH = Geometrie + Material zusammen ergeben ein sichtbares Objekt.
  return new THREE.Mesh(geometrie, material);
}
