// druck-material.js – Wie die Oberfläche der Teile aussieht.
//
// Zwei Ansichten:
//   Modell:   glatt und einfarbig, jedes Teil in seiner Teilefarbe
//   Gedruckt: Filamentfarbe und -glanz, dazu Schichtlinien
//
// Die Schichtlinien sind keine echte Form (das wären Millionen Dreiecke), sondern ein Trick:
// Ein kleines Programm auf der Grafikkarte ("Shader") kippt an jedem Pixel die Richtung,
// in die die Fläche zeigt, so als wäre dort eine runde Filamentbahn. Das Licht macht den Rest.

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ARTEN } from './filament.js';

export const MAX_LAMPEN = 4;

// Werte, die alle gedruckten Oberflächen gemeinsam haben ("uniforms" = Eingaben für den Shader).
// Ändert man hier etwas, ändern sich alle Teile sofort.
export const gemeinsam = {
  schichthoehe: { value: 0.2 }, // mm
  lampenAnzahl: { value: 0 },
  lampenOrt: { value: Array.from({ length: MAX_LAMPEN }, () => new THREE.Vector3()) },
  lampenLicht: { value: Array.from({ length: MAX_LAMPEN }, () => new THREE.Vector3()) },
};

let spiegelbild = null; // ein einfacher heller Raum, der sich in glänzendem Filament spiegelt

/** Einmal am Anfang aufrufen. */
export function bereiteSpiegelungVor(renderer) {
  const erzeuger = new THREE.PMREMGenerator(renderer);
  spiegelbild = erzeuger.fromScene(new RoomEnvironment(), 0.04).texture;
  erzeuger.dispose();
}

/** Ansicht "Modell": schlicht, in der Teilefarbe. */
export function baueModellMaterial(farbe) {
  return new THREE.MeshStandardMaterial({
    color: farbe,
    roughness: 0.6,
    side: THREE.DoubleSide, // auch Innenseiten zeichnen, die beim Schnitt sichtbar werden
  });
}

/** Ansicht "Gedruckt": echtes Filament mit Schichtlinien. */
export function baueDruckMaterial(filament) {
  const art = ARTEN[filament.art];
  const material = new THREE.MeshPhysicalMaterial({
    color: filament.farbe,
    roughness: art.rauheit,
    metalness: art.metall,
    clearcoat: art.lack,
    clearcoatRoughness: 0.35,
    envMap: spiegelbild,
    envMapIntensity: art.spiegelung,
    side: THREE.DoubleSide,
  });
  material.userData.spiegelung = art.spiegelung; // Grundwert, lampe.js dunkelt ihn nachts ab

  // Three.js setzt seinen Shader aus Bausteinen zusammen. Hier fügen wir unsere eigenen dazwischen.
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, gemeinsam);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_KOPF}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_CODE}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${PIXEL_KOPF}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${PIXEL_SCHICHTEN}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${PIXEL_GLUEHEN}`);
  };
  material.customProgramCacheKey = () => 'ninsida-druck'; // gleicher Shader für alle Filamente
  return material;
}

// ---------- Ab hier: Shader-Sprache GLSL (läuft auf der Grafikkarte) ----------

// Läuft einmal pro Eckpunkt und reicht Werte an die Pixel weiter
const VERTEX_KOPF = /* glsl */ `
  attribute vec4 lichtweg;   // wie viel Material zwischen jeder Lampe und diesem Punkt liegt
  varying vec4 vLichtweg;
  varying vec3 vOrt;         // Position im Teil (mm), y = Höhe beim Drucken
  varying vec3 vHoch;        // "oben" aus Sicht der Kamera
  varying vec3 vQuer;        // Richtung quer zu den Bahnen auf waagerechten Flächen
`;
const VERTEX_CODE = /* glsl */ `
  vLichtweg = lichtweg;
  vOrt = position;
  vHoch = normalMatrix * vec3(0.0, 1.0, 0.0);
  vQuer = normalMatrix * vec3(0.7071, 0.0, 0.7071);
`;

// Läuft für jeden Pixel
const PIXEL_KOPF = /* glsl */ `
  uniform float schichthoehe;
  uniform int lampenAnzahl;
  uniform vec3 lampenOrt[${MAX_LAMPEN}];
  uniform vec3 lampenLicht[${MAX_LAMPEN}];
  varying vec4 vLichtweg;
  varying vec3 vOrt;
  varying vec3 vHoch;
  varying vec3 vQuer;

  float zufall(float n) { return fract(sin(n * 12.9898) * 43758.5453); }

  // 1 = Linien sind groß genug zum Zeichnen, 0 = feiner als ein Pixel (würde nur flimmern)
  float erkennbar(float proPixel) { return 1.0 - smoothstep(0.25, 0.7, proPixel); }
`;

const PIXEL_SCHICHTEN = /* glsl */ `
  {
    vec3 hoch = normalize(vHoch);
    vec3 quer = normalize(vQuer);
    float flach = smoothstep(0.985, 0.999, abs(dot(nonPerturbedNormal, hoch))); // 1 = waagerechte Fläche

    // Wände: Bahnen übereinander. Waagerechte Flächen: Bahnen nebeneinander, 0,42 mm breit, diagonal
    float bahn = vOrt.y / schichthoehe;
    float bahnFlach = (vOrt.x + vOrt.z) * 0.7071 / 0.42;
    float sichtbar = erkennbar(fwidth(bahn)) * (1.0 - flach);
    float sichtbarFlach = erkennbar(fwidth(bahnFlach)) * flach;

    // Jede Bahn ist rund: oben zeigt sie etwas nach oben, unten etwas nach unten
    normal = normalize(normal
      - (hoch - normal * dot(normal, hoch)) * sin(6.2832 * bahn) * 0.5 * sichtbar
      - (quer - normal * dot(normal, quer)) * sin(6.2832 * bahnFlach) * 0.25 * sichtbarFlach);

    // In den Fugen zwischen den Bahnen ist es etwas dunkler
    float fuge = pow(abs(cos(3.1416 * bahn)), 8.0) * sichtbar;
    float fugeFlach = pow(abs(cos(3.1416 * bahnFlach)), 8.0) * sichtbarFlach;
    // Keine Schicht wird genau wie die andere. Das sieht man auch noch von weiter weg als feine Streifen
    float streifen = (zufall(floor(bahn)) - 0.5) * 0.08 * sichtbar
      + (zufall(floor(bahn / 7.0)) - 0.5) * 0.05 * erkennbar(fwidth(bahn / 7.0)) * (1.0 - flach)
      + (zufall(floor(bahn / 23.0)) - 0.5) * 0.03 * erkennbar(fwidth(bahn / 23.0)) * (1.0 - flach);
    diffuseColor.rgb *= (1.0 - 0.3 * fuge - 0.18 * fugeFlach) * (1.0 + streifen);
  }
`;

// Lampe hinter der Wand: Das Filament leuchtet von innen (siehe lampe.js und lichtweg.js)
const PIXEL_GLUEHEN = /* glsl */ `
  for (int i = 0; i < ${MAX_LAMPEN}; i++) {
    if (i >= lampenAnzahl) break;
    vec3 zurLampe = (viewMatrix * vec4(lampenOrt[i], 1.0)).xyz + vViewPosition;
    float abstand2 = dot(zurLampe, zurLampe);
    float winkel = dot(nonPerturbedNormal, zurLampe) / sqrt(abstand2);
    float dahinter = 1.0 - smoothstep(-0.15, 0.05, winkel);
    float durchgelassen = exp(-vLichtweg[i]); // je mehr Material, desto dunkler
    // Hoch 0,6: Dünnes Filament färbt das Licht schwächer, als die Rolle aussieht
    totalEmissiveRadiance += pow(diffuseColor.rgb, vec3(0.6)) * lampenLicht[i] / abstand2
      * dahinter * (0.4 + 0.6 * abs(winkel)) * durchgelassen;
  }
`;
