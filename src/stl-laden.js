// stl-laden.js – Liest eine STL-Datei und macht daraus ein 3D-Objekt, das auf dem Druckbett steht.

import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

const loader = new STLLoader();

/**
 * Wandelt eine STL-Datei (vom Drag-and-drop oder vom Knopf) in ein Mesh um.
 * "async" heißt: Das Lesen der Datei dauert einen Moment, das Ergebnis kommt etwas später.
 */
export async function ladeStl(datei) {
  // 1) Dateiinhalt als rohe Bytes lesen (STL kann Text oder binär sein, der Loader kann beides)
  const bytes = await datei.arrayBuffer();

  // 2) Bytes in eine Geometrie (die Form aus Dreiecken) umwandeln
  const geometrie = loader.parse(bytes);

  // 3) Achsen anpassen: In der STL ist Z oben, in Three.js ist Y oben.
  //    Wir kippen das Modell daher um -90° um die X-Achse.
  geometrie.rotateX(-Math.PI / 2);

  // 4) Aufs Bett stellen: waagerecht mittig, Unterseite genau auf Höhe 0
  geometrie.computeBoundingBox(); // die kleinste Kiste, die das Modell umschließt
  const kiste = geometrie.boundingBox;
  const mitteX = (kiste.min.x + kiste.max.x) / 2;
  const mitteZ = (kiste.min.z + kiste.max.z) / 2;
  geometrie.translate(-mitteX, -kiste.min.y, -mitteZ);

  // 5) Aussehen: Ninsida-Orange, matt wie PLA
  const material = new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.6 });

  const modell = new THREE.Mesh(geometrie, material);
  modell.name = datei.name;
  return modell;
}
