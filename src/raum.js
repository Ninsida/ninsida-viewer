// raum.js – Ein einfacher Raum für das Lampenlicht: Boden, Rückwand und linke Wand.
// Darauf sieht man Schatten und Lichtmuster.

import * as THREE from 'three';

/**
 * Baut den Raum. Er ist zuerst unsichtbar.
 */
export function erstelleRaum(szene) {
  const gruppe = new THREE.Group();
  gruppe.visible = false;
  szene.add(gruppe);

  const flaeche = (farbe) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: farbe, roughness: 0.95 }),
    );
    mesh.receiveShadow = true;
    gruppe.add(mesh);
    return mesh;
  };
  const boden = flaeche('#a89a88'); // wie ein heller Holztisch
  const rueckwand = flaeche('#ddd8cf');
  const linkeWand = flaeche('#ddd8cf');
  boden.rotation.x = -Math.PI / 2;
  linkeWand.rotation.y = Math.PI / 2;

  return {
    gruppe,
    /** Raum passend zum Modell aufstellen. Gibt den Abstand von der Mitte bis zur Wand zurück. */
    passeAn(kiste) {
      const g = kiste.getSize(new THREE.Vector3());
      const mitte = kiste.getCenter(new THREE.Vector3());
      const abstand = Math.max(g.x, g.y, g.z) * 0.95 + 20;
      const gross = abstand * 14; // so groß, dass man die Ränder nicht sieht

      boden.scale.setScalar(gross);
      boden.position.set(mitte.x, kiste.min.y - 0.1, mitte.z);
      rueckwand.scale.setScalar(gross);
      linkeWand.scale.setScalar(gross);
      // Die Wände treffen sich hinten links. Ihre Unterkante und Ecke liegen genau aufeinander.
      const ecke = new THREE.Vector3(mitte.x - abstand, boden.position.y, mitte.z - abstand);
      rueckwand.position.set(ecke.x + gross / 2, ecke.y + gross / 2, ecke.z);
      linkeWand.position.set(ecke.x, ecke.y + gross / 2, ecke.z + gross / 2);
      return abstand;
    },
  };
}
