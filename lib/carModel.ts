import * as THREE from 'three';

// Challenger "Go Mango" scheme in the island's palette: orange body, black twin stripes, black grille and trim
export const TOY: Record<string, string> = {
  Paint: '#f86a1e', Stripe: '#1d1424', Trim: '#1d1424', Glass: '#24324a', Interior: '#3a2a2a', Leather: '#2a1f1f', Chrome: '#d9d4cc',
  Taillight: '#8a0010', TailDim: '#4a0007', Caliper: '#ffb000', Rim: '#2e2a33', Tire: '#221e26', TireLetter: '#221e26', Mesh: '#151018', Plate: '#f7efe2', Rotor: '#9c8f7c', Stitch: '#f86a1e',
};


// clone the glTF car and repaint it in the island palette (shared by the game and the /site background)
export function toyCar(scene: THREE.Object3D) {
  const chassis = scene.clone(true), mats: Record<string, THREE.MeshStandardMaterial> = {};
  chassis.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    const old = m.material as THREE.MeshStandardMaterial, c = TOY[old.name];
    if (c) m.material = mats[old.name] ??= new THREE.MeshStandardMaterial({ color: c, roughness: old.name === 'Glass' ? 0.2 : old.name === 'Paint' ? 0.45 : 0.7, metalness: old.name === 'Chrome' || old.name === 'Rim' ? 0.4 : 0, emissive: old.emissive, emissiveIntensity: old.emissiveIntensity });
  });
  return { chassis, mats };
}
