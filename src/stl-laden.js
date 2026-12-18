// stl-laden.js – Liest eine STL-Datei und macht daraus ein Teil für die Baugruppe.

import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

const loader = new STLLoader();

/**
 * Wandelt eine STL-Datei in eine Liste mit genau einem Teil um: [{ name, geometrie }].
 * (Eine Liste, damit STL und 3MF gleich aussehen – eine 3MF liefert oft mehrere Teile.)
 * "async" heißt: Das Lesen der Datei dauert einen Moment, das Ergebnis kommt etwas später.
 */
export async function ladeStl(datei) {
  // Dateiinhalt als rohe Bytes lesen (STL kann Text oder binär sein, der Loader kann beides)
  const bytes = await datei.arrayBuffer();

  // Bytes in eine Geometrie (die Form aus Dreiecken) umwandeln.
  // Die Koordinaten bleiben wie in der Datei: Z oben, mm.
  const geometrie = loader.parse(bytes);

  // Name ohne ".stl" am Ende
  const name = datei.name.replace(/\.stl$/i, '');
  return [{ name, geometrie }];
}
