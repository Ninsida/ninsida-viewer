// bvh.js – Schaltet three-mesh-bvh ein: Strahlen finden ihre Treffer damit viel schneller.
//
// Das Paket sortiert die Dreiecke in ineinander verschachtelte Kisten. Ein Strahl prüft
// dann nur noch die Dreiecke in den Kisten, die er wirklich durchquert.

import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';

// In Three.js einklinken (so steht es in der Anleitung des Pakets)
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/** Vorsortierung für alle Teile berechnen, die noch keine haben. */
export function bereiteStrahlenVor(teile) {
  for (const teil of teile) {
    if (!teil.geometry.boundsTree) teil.geometry.computeBoundsTree();
  }
}
