// steuerung.js – Kamera mit Maus und Touch bewegen (OrbitControls).
//
// Maus:   linke Taste ziehen = drehen, Mausrad = zoomen, rechte Taste ziehen = verschieben
// Touch:  ein Finger = drehen, zwei Finger = zoomen und verschieben

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

/**
 * Verbindet die Kamera mit der Maus- und Touch-Steuerung.
 * Gibt die Steuerung zurück; sie muss in jeder Animationsrunde aktualisiert werden.
 */
export function erstelleSteuerung(kamera, canvas) {
  const steuerung = new OrbitControls(kamera, canvas);
  steuerung.enableDamping = true; // sanftes Auslaufen statt abruptem Stopp
  steuerung.dampingFactor = 0.08;
  steuerung.maxPolarAngle = Math.PI * 0.95; // nicht ganz unter das Druckbett drehen
  return steuerung;
}

/**
 * Richtet die Kamera so aus, dass das ganze Objekt gut ins Bild passt.
 * Mit blickBehalten = true bleibt die Blickrichtung, nur Abstand und Mitte ändern sich.
 * luft = wie viel Platz drumherum (1,2 = 20 % mehr als nötig).
 */
export function kameraAufObjekt(kamera, steuerung, objekt, blickBehalten = false, luft = 1.2) {
  // Eine unsichtbare Kugel um das Objekt bestimmt seinen Mittelpunkt und seine Größe
  const kiste = new THREE.Box3().setFromObject(objekt);
  const kugel = kiste.getBoundingSphere(new THREE.Sphere());

  // Abstand so wählen, dass die Kugel in den Blickwinkel der Kamera passt.
  // Bei schmalen Fenstern (z. B. Handy hochkant) ist der Blickwinkel zur Seite kleiner,
  // darum nehmen wir den kleineren der beiden Winkel.
  const senkrecht = THREE.MathUtils.degToRad(kamera.fov);
  const waagerecht = 2 * Math.atan(Math.tan(senkrecht / 2) * kamera.aspect);
  const blickwinkel = Math.min(senkrecht, waagerecht);
  const abstand = (kugel.radius / Math.sin(blickwinkel / 2)) * luft;

  // Kamera schräg von vorne oben auf den Mittelpunkt richten (oder von da, wo sie gerade ist)
  const richtung = blickBehalten
    ? kamera.position.clone().sub(steuerung.target).normalize()
    : new THREE.Vector3(0.8, 0.6, 1).normalize();
  kamera.position.copy(kugel.center).addScaledVector(richtung, abstand);
  steuerung.target.copy(kugel.center);
  steuerung.update();
}
