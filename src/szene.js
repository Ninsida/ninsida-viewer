// szene.js – Der Viewer-Kern: Szene, Kamera, Renderer und Licht.
// Alle späteren Werkzeuge (Schnitt, Messen, ...) bauen auf diesem Kern auf.

import * as THREE from 'three';

/**
 * Baut eine leere 3D-Szene im angegebenen HTML-Element auf.
 * Gibt Szene, Kamera und Renderer zurück, damit andere Module sie nutzen können.
 */
export function erstelleSzene(container) {
  // 1) Die SZENE: der "Raum", in den wir alle 3D-Objekte legen.
  const szene = new THREE.Scene();
  szene.background = new THREE.Color('#1a1a1d');

  // 2) Die KAMERA: unser Auge in der Szene.
  //    PerspectiveCamera(Blickwinkel in Grad, Seitenverhältnis, nahe Grenze, ferne Grenze)
  //    Einheiten: 1 = 1 Millimeter (passend für 3D-Druck).
  const kamera = new THREE.PerspectiveCamera(
    45,
    container.clientWidth / container.clientHeight,
    1,
    12000,
  );
  kamera.position.set(60, 50, 80); // etwas schräg von oben vorne
  kamera.lookAt(0, 0, 0); // Blick auf die Mitte

  // 3) Der RENDERER: malt das, was die Kamera sieht, als Bild in den Browser.
  const renderer = new THREE.WebGLRenderer({
    antialias: true, // glatte Kanten
    stencil: true, // Schablone, die schnitt.js für die gefüllten Schnittflächen braucht
  });
  // Tone Mapping: zu helles Licht sanft in den darstellbaren Bereich drücken, wie eine Kamera
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.setPixelRatio(window.devicePixelRatio); // scharf auf Retina-Bildschirmen
  renderer.setSize(container.clientWidth, container.clientHeight);
  container.appendChild(renderer.domElement); // das Zeichenfeld (canvas) in die Seite einfügen

  // 4) LICHT: ohne Licht wäre ein normales Material komplett schwarz.
  //    Umgebungslicht hellt alles gleichmäßig etwas auf ...
  const umgebungslicht = new THREE.AmbientLight('#ffffff', 0.6);
  szene.add(umgebungslicht);
  //    ... und ein gerichtetes Licht (wie die Sonne) sorgt für helle und dunkle Seiten.
  const sonne = new THREE.DirectionalLight('#ffffff', 2.0);
  sonne.position.set(50, 100, 70);
  szene.add(sonne);

  // Wenn das Browserfenster seine Größe ändert, passen wir Kamera und Bild an.
  window.addEventListener('resize', () => {
    kamera.aspect = container.clientWidth / container.clientHeight;
    kamera.updateProjectionMatrix();
    renderer.setSize(container.clientWidth, container.clientHeight);
  });

  return { szene, kamera, renderer, tageslicht: [umgebungslicht, sonne] };
}
