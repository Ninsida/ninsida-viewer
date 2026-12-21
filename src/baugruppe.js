// baugruppe.js – Fasst mehrere Teile zu einem Modell zusammen und stellt es aufs Druckbett.
//
// Jedes Teil kommt als { name, geometrie } herein. Wurde es im Viewer zerlegt, bringt es noch
// farbe, sichtbar und schnittVektor mit (siehe zerlegen.js). Das Panel "Druck" ergänzt filament und vase.
// Die Teile behalten ihre Lage zueinander – nur die ganze Gruppe wird verschoben.

import * as THREE from 'three';
import { baueModellMaterial } from './druck-material.js';

// Farben, damit man die Teile auseinanderhalten kann (erste Farbe = Ninsida-Orange)
const FARBEN = ['#ff7a1a', '#4fa3ff', '#7bd389', '#f2c14e', '#c77dff', '#ff6b8b', '#5ce1e6', '#b0b0b8'];

/**
 * Achsen anpassen: In STL/3MF ist Z oben, in Three.js ist Y oben → um -90° um X kippen.
 * Nur einmal direkt nach dem Lesen der Dateien aufrufen.
 */
export function stelleAufrecht(teile) {
  for (const teil of teile) teil.geometrie.rotateX(-Math.PI / 2);
  return teile;
}

/**
 * Baut aus einer Liste von Teilen eine THREE.Group, die mittig auf dem Bett steht.
 */
export function erstelleBaugruppe(teile) {
  const gruppe = new THREE.Group();

  // Farben, die schon vergeben sind (nach dem Zerlegen behalten Teile ihre Farbe)
  const vergeben = teile.filter((teil) => teil.farbe).map((teil) => `#${teil.farbe.getHexString()}`);

  teile.forEach((teil, nummer) => {
    let farbe = teil.farbe;
    if (!farbe) {
      // Erste noch freie Farbe; sind alle weg, geht es von vorne los (% = Rest beim Teilen)
      farbe = FARBEN.find((f) => !vergeben.includes(f)) || FARBEN[nummer % FARBEN.length];
      vergeben.push(farbe);
    }

    const mesh = new THREE.Mesh(teil.geometrie, baueModellMaterial(farbe));
    mesh.name = teil.name;
    mesh.visible = teil.sichtbar ?? true; // ?? = "wenn nichts angegeben ist, dann"
    mesh.userData.teil = teil; // der Listeneintrag mit Filament, Vasenmodus usw.
    mesh.userData.farbe = mesh.material.color.clone(); // Teilefarbe, auch wenn gerade Filament gezeigt wird
    mesh.userData.schnittVektor = teil.schnittVektor;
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
