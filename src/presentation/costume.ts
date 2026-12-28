/** The direct children and transform pivots are the layer boundaries in tools/art/miner.py. */
function children(parent: Element): Element[] {
  return Array.from(parent.childNodes).filter((node): node is Element => node.nodeType === 1);
}

function transform(node: Element): string {
  return node.getAttribute('transform') ?? '';
}

function parts(svg: string) {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) throw new Error('Invalid miner SVG');
  const layers = children(root);
  const defs = layers.find((node) => node.localName === 'defs');
  const head = layers.find((node) => transform(node).endsWith('165 187)'));
  const left = layers.find((node) => transform(node).startsWith('translate(92 241)'));
  const right = layers.find((node) => transform(node).startsWith('translate(230 240)'));
  if (!defs || !head || !left || !right) throw new Error('Missing miner layer');
  const face = children(head);
  const eye = face.findIndex((node) => transform(node).startsWith('translate(149 144)'));
  if (eye < 0) throw new Error('Missing miner expression');
  return { doc, root, layers, defs, head, left, right, expression: face.slice(eye) };
}

/** Combine two shipped SVGs without changing the originals or their viewBox. */
export function composeCostume(skin: string, pose: string, skinSvg: string, poseSvg: string): string {
  const suit = parts(skinSvg);
  // The generator prefixes both paint URLs and gradient IDs with the source filename.
  // Share the suit's palette (notably sleeves, cuffs and gloves) before filling any gaps.
  const frame = parts(poseSvg.replaceAll(`miner-${pose}-`, `miner-${skin}-`));
  const copy = (node: Element) => suit.doc.importNode(node, true);
  const ids = new Set(children(suit.defs).map((node) => node.getAttribute('id')));
  for (const gradient of children(frame.defs)) {
    const id = gradient.getAttribute('id');
    if (id && !ids.has(id)) {
      suit.defs.appendChild(copy(gradient));
      ids.add(id);
    }
  }

  // Helmet rims on the two sealed suits are separate, stationary foreground layers.
  if (skin !== 'astronaut' && skin !== 'diver') suit.head.setAttribute('transform', transform(frame.head));
  for (const node of suit.expression) suit.head.removeChild(node);
  for (const node of frame.expression) suit.head.appendChild(copy(node));

  suit.root.removeChild(suit.left);
  suit.root.removeChild(suit.right);
  // Victory raises the arms behind the head. Other arms sit in front of the gear.
  const headIndex = frame.layers.indexOf(frame.head);
  const rightIndex = frame.layers.indexOf(frame.right);
  const before = rightIndex < headIndex ? suit.head : null;
  suit.root.insertBefore(copy(frame.left), before);
  suit.root.insertBefore(copy(frame.right), before);
  // The coin and victory glints are painted last, above both hands and gear.
  for (const node of frame.layers.slice(Math.max(headIndex, rightIndex) + 1)) suit.root.appendChild(copy(node));

  const svg = new XMLSerializer().serializeToString(suit.root);
  for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) {
    if (!ids.has(id)) throw new Error(`Missing miner gradient: ${id}`);
  }
  return svg;
}
