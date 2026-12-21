// wuerfel.js – Ein Testwürfel, damit beim Start schon etwas zu sehen ist.

import * as THREE from 'three';

/**
 * Erzeugt einen Würfel mit der angegebenen Kantenlänge in mm.
 * Gleiches Format wie bei STL und 3MF: { name, geometrie }
 */
export function erstelleWuerfel(kantenlaenge = 30) {
  return {
    name: 'Testwürfel',
    geometrie: new THREE.BoxGeometry(kantenlaenge, kantenlaenge, kantenlaenge).toNonIndexed(),
  };
}
