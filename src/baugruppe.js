// baugruppe.js – Fasst mehrere Teile zu einem Modell zusammen und stellt es aufs Druckbett.
//
// Jedes Teil kommt als { name, geometrie } herein, in Druck-Koordinaten (Z ist oben, Maße in mm).
// Die Teile behalten ihre Lage zueinander – nur die ganze Gruppe wird verschoben.

import * as THREE from 'three';

// Farben, damit man die Teile auseinanderhalten kann (erste Farbe = Ninsida-Orange)
const FARBEN = ['#ff7a1a', '#4fa3ff', '#7bd389', '#f2c14e', '#c77dff', '#ff6b8b', '#5ce1e6', '#b0b0b8'];

/**
 * Baut aus einer Liste von Teilen eine THREE.Group, die mittig auf dem Bett steht.
 */
export function erstelleBaugruppe(teile) {
  const gruppe = new THREE.Group();

  teile.forEach((teil, nummer) => {
    // Achsen anpassen: In STL/3MF ist Z oben, in Three.js ist Y oben → um -90° um X kippen
    teil.geometrie.rotateX(-Math.PI / 2);

    const material = new THREE.MeshStandardMaterial({
      color: FARBEN[nummer % FARBEN.length], // % = Rest beim Teilen: nach der letzten Farbe von vorn
      roughness: 0.6,
      side: THREE.DoubleSide, // auch Innenseiten zeichnen, die beim Schnitt sichtbar werden
    });
    const mesh = new THREE.Mesh(teil.geometrie, material);
    mesh.name = teil.name;
    gruppe.add(mesh);
  });

  // Die ganze Gruppe aufs Bett stellen: waagerecht mittig, Unterseite auf Höhe 0
  const kiste = new THREE.Box3().setFromObject(gruppe);
  const mitte = kiste.getCenter(new THREE.Vector3());
  gruppe.position.set(-mitte.x, -kiste.min.y, -mitte.z);

  return gruppe;
}

/**
 * Gibt den Speicher aller Teile frei (wenn ein neues Modell geladen wird).
 */
export function entferneBaugruppe(szene, gruppe) {
  szene.remove(gruppe);
  gruppe.traverse((objekt) => {
    // traverse = alle Kinder durchgehen; nur Meshes haben Geometrie und Material
    if (objekt.isMesh) {
      objekt.geometry.disposeBoundsTree?.(); // Vorsortierung von messen.js, falls vorhanden
      objekt.geometry.dispose();
      objekt.material.dispose();
    }
  });
}
