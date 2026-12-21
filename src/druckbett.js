// druckbett.js – Das Druckbett als Platte mit Raster unter dem Modell.
//
// Achtung Achsen: In Three.js zeigt Y nach oben. Im 3D-Druck (und in STL-Dateien) ist Z oben.
// Das Bett liegt deshalb flach in der X-Z-Ebene, seine Mitte ist der Punkt (0, 0, 0).

import * as THREE from 'three';

// Größe der Druckbetten in mm (Breite x Tiefe), so wie Bambu Studio sie in 3MF-Dateien angibt.
// bambuName = wie der Drucker in der 3MF heißt (für die automatische Wahl in bett-wahl.js)
export const BETTEN = {
  a1mini: { name: 'A1 mini', bambuName: 'Bambu Lab A1 mini', breite: 180, tiefe: 180 },
  a2l: { name: 'A2L', bambuName: 'Bambu Lab A2L', breite: 330, tiefe: 320 },
};

const RASTER_ABSTAND = 10; // ein Rasterkästchen = 10 mm

/**
 * Legt ein Druckbett in die Szene. Gibt eine Funktion zurück, mit der man das Bett wechseln kann.
 */
export function erstelleDruckbett(szene, startBett = 'a1mini') {
  // Eine Gruppe fasst Platte, Raster und Rand zusammen, damit wir sie gemeinsam austauschen können
  const gruppe = new THREE.Group();
  szene.add(gruppe);

  function baue(schluessel) {
    // Altes Bett entfernen und Speicher freigeben
    gruppe.children.forEach((teil) => {
      teil.geometry.dispose();
      teil.material.dispose();
    });
    gruppe.clear();

    // "aus" = kein Druckbett anzeigen, die Gruppe bleibt einfach leer
    if (schluessel === 'aus') return;

    const { breite, tiefe } = BETTEN[schluessel];

    // 1) Die Platte: ein flaches Rechteck, um 90° gekippt, damit es waagerecht liegt
    const platte = new THREE.Mesh(
      new THREE.PlaneGeometry(breite, tiefe),
      new THREE.MeshStandardMaterial({ color: '#2a2a2f', roughness: 0.9 }),
    );
    platte.rotation.x = -Math.PI / 2;
    platte.position.y = -0.05; // minimal tiefer, damit das Raster sichtbar darüber liegt
    gruppe.add(platte);

    // 2) Das Raster: Linien alle 10 mm
    const raster = erstelleRaster(breite, tiefe, RASTER_ABSTAND, '#3d3d44');
    gruppe.add(raster);

    // 3) Der Rand: orange Linie um das Bett
    const rand = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(breite, tiefe)),
      new THREE.LineBasicMaterial({ color: '#ff7a1a' }),
    );
    rand.rotation.x = -Math.PI / 2;
    gruppe.add(rand);

    // Dunkle Farben des Betts nicht vom Tone Mapping (siehe szene.js) verändern lassen
    for (const teil of gruppe.children) teil.material.toneMapped = false;
  }

  baue(startBett);
  return {
    wechsle: baue,
    setzeSichtbar(an) {
      gruppe.visible = an;
    },
  };
}

/**
 * Baut ein Linienraster (Three.js hat GridHelper, der kann aber nur quadratische Raster).
 */
function erstelleRaster(breite, tiefe, abstand, farbe) {
  const punkte = [];
  const halbeBreite = breite / 2;
  const halbeTiefe = tiefe / 2;

  // Linien von vorne nach hinten
  for (let x = -halbeBreite; x <= halbeBreite + 0.001; x += abstand) {
    punkte.push(x, 0, -halbeTiefe, x, 0, halbeTiefe);
  }
  // Linien von links nach rechts
  for (let z = -halbeTiefe; z <= halbeTiefe + 0.001; z += abstand) {
    punkte.push(-halbeBreite, 0, z, halbeBreite, 0, z);
  }

  const geometrie = new THREE.BufferGeometry();
  geometrie.setAttribute('position', new THREE.Float32BufferAttribute(punkte, 3));
  return new THREE.LineSegments(geometrie, new THREE.LineBasicMaterial({ color: farbe }));
}
