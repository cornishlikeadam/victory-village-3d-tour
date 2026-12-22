// A made-up bathroom and kitchenette built from boxes, so the demo runs with no
// model file. Its material names are deliberately ordinary ones that no bundled
// profile lists: every surface below is found by the name rules alone.
// It is not a Victory Village room and its sizes are not measurements.
import * as THREE from 'three';

export function sampleRoom(): THREE.Group {
  const room = new THREE.Group();
  const materials = new Map<string, THREE.MeshStandardMaterial>();
  const material = (name: string, color: string, roughness = 0.6, metalness = 0) => {
    let m = materials.get(name);
    if (!m) materials.set(name, (m = Object.assign(new THREE.MeshStandardMaterial({ color, roughness, metalness }), { name })));
    return m;
  };
  const box = (name: string, m: THREE.Material, size: [number, number, number], at: [number, number, number]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), m);
    mesh.name = name;
    mesh.position.set(...at);
    room.add(mesh);
  };
  const paint = material('Interior Paint', '#ebe4d8', 0.9);
  const tile = material('Bathroom Wall Tile', '#f1eee7', 0.3);
  const counter = material('Quartz Counter', '#d9d6cf', 0.35);
  const cabinet = material('Shaker Cabinet', '#eceae4', 0.6);
  const steel = material('Brushed Steel', '#b9bcbf', 0.3, 1);
  box('Floor', material('Oak Plank Floor', '#a98a62', 0.55), [5, 0.04, 3.2], [0, -0.02, 0]);
  box('Bath floor', material('Bathroom Floor Tile', '#b9ae9c', 0.5), [2.3, 0.02, 3.1], [-1.3, 0.01, 0]);
  box('Wall back', paint, [5, 2.2, 0.1], [0, 1.1, -1.65]);
  box('Wall left', paint, [0.1, 2.2, 3.2], [-2.5, 1.1, 0]);
  box('Partition', paint, [0.1, 2.2, 1.9], [-0.1, 1.1, -0.65]);
  box('Shower back', tile, [1.2, 2, 0.02], [-1.85, 1, -1.59]);
  box('Shower side', tile, [0.02, 2, 1], [-2.44, 1, -1.09]);
  box('Shower pan', material('Shower Acrylic', '#f4f2ec', 0.3), [1.2, 0.1, 1], [-1.85, 0.06, -1.09]);
  box('Shower head', steel, [0.12, 0.04, 0.18], [-1.85, 1.85, -1.45]);
  box('Vanity', cabinet, [0.85, 0.8, 0.5], [-0.62, 0.4, -1.35]);
  box('Vanity top', counter, [0.9, 0.04, 0.54], [-0.62, 0.82, -1.33]);
  box('Mirror', material('Mirror', '#dfe6ea', 0.05, 1), [0.8, 0.8, 0.02], [-0.62, 1.45, -1.59]);
  box('Kitchen base', cabinet, [1.9, 0.86, 0.6], [1.35, 0.43, -1.3]);
  box('Kitchen counter', counter, [1.96, 0.04, 0.64], [1.35, 0.88, -1.28]);
  box('Backsplash', tile, [1.9, 0.5, 0.02], [1.35, 1.15, -1.59]);
  box('Tap', steel, [0.03, 0.26, 0.03], [1.35, 1.03, -1.45]);
  box('Window', material('Window Glazing', '#cfe6f2', 0.1), [1.2, 1, 0.02], [1.35, 1.95, -1.59]);
  return room;
}
