const C0 = [0, 0];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const div = (a, b) => {
  const d = b[0] * b[0] + b[1] * b[1];
  if (!d) return [0, 0];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const inv = (a) => div([1, 0], a);
const mag = (a) => Math.hypot(a[0], a[1]);
const formatComplex = (value) => {
  const real = Math.abs(value[0]) < 1e-10 ? 0 : Number(value[0].toPrecision(4));
  const imaginary = Math.abs(value[1]) < 1e-10 ? 0 : Number(Math.abs(value[1]).toPrecision(4));
  if (!imaginary) return `${real}`;
  return `${real}${value[1] < 0 ? ' − ' : ' + '}${imaginary}j`;
};

function solveLinear(matrix, rhs) {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row.map((v) => [...v]), [...rhs[i]]]);
  for (let col = 0; col < n; col += 1) {
    let pivot = col;
    for (let row = col + 1; row < n; row += 1) {
      if (mag(a[row][col]) > mag(a[pivot][col])) pivot = row;
    }
    if (mag(a[pivot][col]) < 1e-12) throw new Error('Circuit is floating or has no unique solution. Add a ground and check for shorted voltage sources.');
    [a[col], a[pivot]] = [a[pivot], a[col]];
    const divisor = a[col][col];
    for (let j = col; j <= n; j += 1) a[col][j] = div(a[col][j], divisor);
    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let j = col; j <= n; j += 1) a[row][j] = sub(a[row][j], mul(factor, a[col][j]));
    }
  }
  return a.map((row) => row[n]);
}

const GRID_STEP = 20;
const GRID_VERSION = 3;
const legacyPinLayouts = {
  GND: [[0, 0]], POT: [[-34, 0], [34, 0], [0, -34]],
  OPAMP: [[-42, -16], [-42, 16], [42, 0], [0, -42], [0, 42]],
  TIMER555: [[-38, -30], [-38, -10], [-38, 10], [-38, 30], [38, -30], [38, -10], [38, 10], [38, 30]],
  AND: [[-38, -12], [-38, 12], [38, 0]], OR: [[-38, -12], [-38, 12], [38, 0]], XOR: [[-38, -12], [-38, 12], [38, 0]], NOT: [[-38, 0], [38, 0]],
  NPN: [[-34, 0], [30, -26], [30, 26]], PNP: [[-34, 0], [30, -26], [30, 26]], NMOS: [[-34, 0], [30, -26], [30, 26]], PMOS: [[-34, 0], [30, -26], [30, 26]],
  RELAY: [[-38, -14], [-38, 14], [38, -14], [38, 14]], XFMR: [[-34, -16], [-34, 16], [34, -16], [34, 16]],
  THERM: [[-34, -18], [-34, 18], [34, 0]], HALL: [[-34, -18], [-34, 18], [34, 0]], ULTRASONIC: [[-38, -12], [-38, 12], [38, -12], [38, 12]]
};
const PIN_LAYOUTS = {
  GND: [[0, 0]], POT: [[-40, 0], [40, 0], [0, -40]],
  VCVS: [[40, 0], [-40, 0], [0, -40], [0, 40]], VCCS: [[40, 0], [-40, 0], [0, -40], [0, 40]], CCCS: [[40, 0], [-40, 0], [0, -40], [0, 40]], CCVS: [[40, 0], [-40, 0], [0, -40], [0, 40]],
  OPAMP: [[-40, -20], [-40, 20], [40, 0], [0, -40], [0, 40]],
  TIMER555: [[-40, -40], [-40, -20], [-40, 20], [-40, 40], [40, -40], [40, -20], [40, 20], [40, 40]],
  AND: [[-40, -20], [-40, 20], [40, 0]], OR: [[-40, -20], [-40, 20], [40, 0]], XOR: [[-40, -20], [-40, 20], [40, 0]], NOT: [[-40, 0], [40, 0]],
  NPN: [[-40, 0], [40, -20], [40, 20]], PNP: [[-40, 0], [40, -20], [40, 20]], NMOS: [[-40, 0], [40, -20], [40, 20]], PMOS: [[-40, 0], [40, -20], [40, 20]],
  RELAY: [[-40, -20], [-40, 20], [40, -20], [40, 20]], XFMR: [[-40, -20], [-40, 20], [40, -20], [40, 20]],
  THERM: [[-40, -20], [-40, 20], [40, 0]], HALL: [[-40, -20], [-40, 20], [40, 0]], ULTRASONIC: [[-40, -20], [-40, 20], [40, -20], [40, 20]]
};
const componentPinOffsets = (type) => ['V', 'AC', 'BATT', 'CLK'].includes(type) ? [[40, 0], [-40, 0]] : PIN_LAYOUTS[type] || [[-40, 0], [40, 0]];

function pinPositions(component) {
  const angle = (component.rotation || 0) * Math.PI / 180;
  const flipX = component.flipX ? -1 : 1;
  const flipY = component.flipY ? -1 : 1;
  return componentPinOffsets(component.type).map(([offsetX, offsetY]) => {
    const rotatedX = offsetX * Math.cos(angle) - offsetY * Math.sin(angle);
    const rotatedY = offsetX * Math.sin(angle) + offsetY * Math.cos(angle);
    return {
      x: component.x + rotatedX * flipX,
      y: component.y + rotatedY * flipY
    };
  });
}

const roundCircuitGrid = (value) => Math.round(value / GRID_STEP) * GRID_STEP;
const positionsForOffsets = (component, offsets) => {
  const angle = (component.rotation || 0) * Math.PI / 180;
  const flipX = component.flipX ? -1 : 1;
  const flipY = component.flipY ? -1 : 1;
  return offsets.map(([x, y]) => ({
    x: component.x + (x * Math.cos(angle) - y * Math.sin(angle)) * flipX,
    y: component.y + (x * Math.sin(angle) + y * Math.cos(angle)) * flipY
  }));
};
export function normalizeCircuitGrid(circuit) {
  const source = circuit && typeof circuit === 'object' ? circuit : {};
  if (source.gridVersion >= GRID_VERSION) return source;
  const oldComponents = Array.isArray(source.components) ? source.components : [];
  const baseCenters = oldComponents.map((component) => ({
    x: roundCircuitGrid(Number(component.x) || 0), y: roundCircuitGrid(Number(component.y) || 0)
  }));
  const pinEntries = oldComponents.flatMap((component, componentIndex) => {
    const angle = (component.rotation || 0) * Math.PI / 180;
    const flipX = component.flipX ? -1 : 1;
    const flipY = component.flipY ? -1 : 1;
    const newOffsets = componentPinOffsets(component.type);
    const offsets = newOffsets.map(([x, y]) => ({ x: (x * Math.cos(angle) - y * Math.sin(angle)) * flipX, y: (x * Math.sin(angle) + y * Math.cos(angle)) * flipY }));
    const oldOffsets = source.gridVersion >= 2 ? (PIN_LAYOUTS[component.type] || [[-40, 0], [40, 0]]) : (legacyPinLayouts[component.type] || [[-34, 0], [34, 0]]);
    const oldPoints = positionsForOffsets(component, oldOffsets);
    return oldPoints.map((old, pinIndex) => ({ componentIndex, old, offset: offsets[pinIndex] })).filter((pin) => pin.offset);
  });
  const parents = pinEntries.map((_, index) => index);
  const findRoot = (index) => {
    while (parents[index] !== index) { parents[index] = parents[parents[index]]; index = parents[index]; }
    return index;
  };
  for (let i = 0; i < pinEntries.length; i += 1) {
    for (let j = i + 1; j < pinEntries.length; j += 1) {
      if (Math.hypot(pinEntries[i].old.x - pinEntries[j].old.x, pinEntries[i].old.y - pinEntries[j].old.y) <= 10) parents[findRoot(i)] = findRoot(j);
    }
  }
  const groups = new Map();
  pinEntries.forEach((pin, index) => {
    const root = findRoot(index);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(pin);
  });
  const adjacency = oldComponents.map(() => []);
  for (const group of groups.values()) {
    const representative = group[0];
    for (const pin of group) {
      if (pin.componentIndex === representative.componentIndex) continue;
      const dx = representative.offset.x - pin.offset.x;
      const dy = representative.offset.y - pin.offset.y;
      adjacency[representative.componentIndex].push({ to: pin.componentIndex, dx, dy });
      adjacency[pin.componentIndex].push({ to: representative.componentIndex, dx: -dx, dy: -dy });
    }
  }
  const centers = Array(oldComponents.length);
  for (let root = 0; root < oldComponents.length; root += 1) {
    if (centers[root]) continue;
    centers[root] = baseCenters[root];
    const queue = [root];
    while (queue.length) {
      const from = queue.shift();
      for (const edge of adjacency[from]) {
        if (centers[edge.to]) continue;
        centers[edge.to] = {
          x: roundCircuitGrid(centers[from].x + edge.dx), y: roundCircuitGrid(centers[from].y + edge.dy)
        };
        queue.push(edge.to);
      }
    }
  }
  const components = oldComponents.map((component, index) => ({ ...component, ...centers[index] }));
  const oldPinList = pinEntries.map((pin) => ({
    old: pin.old,
    next: { x: centers[pin.componentIndex].x + pin.offset.x, y: centers[pin.componentIndex].y + pin.offset.y }
  }));
  const alignPoint = (point) => {
    let nearest = null;
    for (const pin of oldPinList) {
      const distance = Math.hypot(point.x - pin.old.x, point.y - pin.old.y);
      if (distance <= GRID_STEP * Math.SQRT2 / 2 + 0.01 && (!nearest || distance < nearest.distance)) nearest = { ...pin, distance };
    }
    return nearest ? { ...nearest.next } : { x: roundCircuitGrid(Number(point.x) || 0), y: roundCircuitGrid(Number(point.y) || 0) };
  };
  const wires = (Array.isArray(source.wires) ? source.wires : []).map((wire) => {
    const start = alignPoint({ x: Number(wire.x1), y: Number(wire.y1) });
    const end = alignPoint({ x: Number(wire.x2), y: Number(wire.y2) });
    if (!Array.isArray(wire.points) || wire.points.length < 3) {
      const { points: _legacyTwoPointRoute, ...withoutCustomRoute } = wire;
      return { ...withoutCustomRoute, x1: start.x, y1: start.y, x2: end.x, y2: end.y };
    }
    const raw = wire.points;
    const points = raw.map((point) => ({ x: roundCircuitGrid(Number(point.x) || 0), y: roundCircuitGrid(Number(point.y) || 0) }));
    const last = raw.length - 1;
    const firstHorizontal = Math.abs(raw[0].y - raw[1].y) < 0.01;
    const firstVertical = Math.abs(raw[0].x - raw[1].x) < 0.01;
    const lastHorizontal = Math.abs(raw[last].y - raw[last - 1].y) < 0.01;
    const lastVertical = Math.abs(raw[last].x - raw[last - 1].x) < 0.01;
    points[0] = start; points[last] = end;
    if (firstHorizontal) points[1].y = start.y;
    else if (firstVertical) points[1].x = start.x;
    if (lastHorizontal) points[last - 1].y = end.y;
    else if (lastVertical) points[last - 1].x = end.x;
    return { ...wire, x1: start.x, y1: start.y, x2: end.x, y2: end.y, points };
  });
  return { ...source, gridVersion: GRID_VERSION, components, wires };
}

function buildNodes(components, wires) {
  const points = [];
  const pointFor = (x, y) => {
    const found = points.find((p) => Math.hypot(p.x - x, p.y - y) < 0.01);
    if (found) return found;
    const point = { x, y, parent: points.length };
    points.push(point);
    return point;
  };
  const pins = new Map();
  for (const component of components) pins.set(component.id, pinPositions(component).map(({ x, y }) => pointFor(x, y)));
  const wireRoutes = wires.map((wire) => {
    if (Array.isArray(wire.points) && wire.points.length > 2) return wire.points.map((point) => pointFor(Number(point.x), Number(point.y)));
    const midX = roundCircuitGrid((wire.x1 + wire.x2) / 2);
    return [pointFor(wire.x1, wire.y1), pointFor(midX, wire.y1), pointFor(midX, wire.y2), pointFor(wire.x2, wire.y2)];
  });
  const root = (index) => {
    let p = index;
    while (points[p].parent !== p) p = points[p].parent;
    while (points[index].parent !== index) {
      const next = points[index].parent;
      points[index].parent = p;
      index = next;
    }
    return p;
  };
  const join = (a, b) => { points[root(a.parent)].parent = root(b.parent); };
  const segments = [];
  wireRoutes.forEach((route) => {
    for (let i = 1; i < route.length; i += 1) {
      join(route[i - 1], route[i]);
      if (Math.hypot(route[i].x - route[i - 1].x, route[i].y - route[i - 1].y) > 0.01) segments.push([route[i - 1], route[i]]);
    }
  });
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      if (Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y) <= 1) join(points[i], points[j]);
    }
  }
  const liesOnSegment = (point, a, b) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) return Math.hypot(point.x - a.x, point.y - a.y) <= 1;
    const t = ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared;
    if (t < -0.001 || t > 1.001) return false;
    const projectedX = a.x + t * dx;
    const projectedY = a.y + t * dy;
    return Math.hypot(point.x - projectedX, point.y - projectedY) <= 1;
  };
  for (const segment of segments) {
    for (const point of points) if (liesOnSegment(point, segment[0], segment[1])) join(point, segment[0]);
  }
  for (let i = 0; i < segments.length; i += 1) {
    const [a, b] = segments[i];
    const horizontalA = Math.abs(a.y - b.y) < 0.01;
    const minAx = Math.min(a.x, b.x) - 0.01;
    const maxAx = Math.max(a.x, b.x) + 0.01;
    const minAy = Math.min(a.y, b.y) - 0.01;
    const maxAy = Math.max(a.y, b.y) + 0.01;
    for (let j = i + 1; j < segments.length; j += 1) {
      const [c, d] = segments[j];
      const horizontalB = Math.abs(c.y - d.y) < 0.01;
      const crosses = horizontalA !== horizontalB
        ? (() => {
          const h = horizontalA ? [a, b] : [c, d];
          const v = horizontalA ? [c, d] : [a, b];
          const y = h[0].y;
          const x = v[0].x;
          return x >= Math.min(h[0].x, h[1].x) - 0.01 && x <= Math.max(h[0].x, h[1].x) + 0.01 && y >= Math.min(v[0].y, v[1].y) - 0.01 && y <= Math.max(v[0].y, v[1].y) + 0.01;
        })()
        : horizontalA
          ? Math.abs(a.y - c.y) < 0.01 && Math.max(minAx, Math.min(c.x, d.x)) <= Math.min(maxAx, Math.max(c.x, d.x))
          : Math.abs(a.x - c.x) < 0.01 && Math.max(minAy, Math.min(c.y, d.y)) <= Math.min(maxAy, Math.max(c.y, d.y));
      if (crosses) join(a, c);
    }
  }
  const grounds = components.filter((c) => c.type === 'GND').flatMap((c) => pins.get(c.id));
  let groundRoot = grounds.length ? root(grounds[0].parent) : (points.length ? root(0) : -1);
  grounds.slice(1).forEach((p) => join(p, points[groundRoot]));
  if (grounds.length) groundRoot = root(grounds[0].parent);
  const activeRoots = new Set();
  for (const component of components) {
    pins.get(component.id).forEach((point, pinIndex) => {
      const isUnusedControlPin = ['VCVS', 'VCCS', 'CCCS', 'CCVS'].includes(component.type) && component.controlMode === 'reference' && pinIndex >= 2;
      if (!isUnusedControlPin) activeRoots.add(root(point.parent));
    });
  }
  const roots = [...new Set(points.map((_, i) => root(i)))].filter((r) => r !== groundRoot && activeRoots.has(r));
  const indices = new Map(roots.map((r, i) => [r, i]));
  const nodeOf = (point) => {
    const nodeRoot = root(point.parent);
    return nodeRoot === groundRoot || !activeRoots.has(nodeRoot) ? -1 : indices.get(nodeRoot);
  };
  const locations = new Map([[-1, []], ...roots.map((_, index) => [index, []])]);
  for (const point of points) {
    const index = nodeOf(point);
    const nodeLocations = locations.get(index) || [];
    if (!nodeLocations.some((item) => Math.hypot(item.x - point.x, item.y - point.y) < 0.01)) nodeLocations.push({ x: point.x, y: point.y });
    locations.set(index, nodeLocations);
  }
  const terminalNodes = components.flatMap((component) => pins.get(component.id).map((point, pinIndex) => ({
    componentId: component.id, pinIndex, nodeIndex: nodeOf(point), x: point.x, y: point.y
  })));
  const wireNodes = wires.map((wire, index) => ({ wireId: wire.id, nodeIndex: nodeOf(wireRoutes[index][0]) }));
  return { pins, nodeOf, nodeCount: roots.length, locations, terminalNodes, wireNodes, hasGround: grounds.length > 0 };
}

function meshEquationsFor(components, pins, nodeOf, analysis, frequency) {
  const resistorParts = new Set(['R', 'FUSE', 'NTC', 'LDR', 'LAMP', 'MOTOR', 'BUZZER']);
  const voltageSources = new Set(['V', 'AC', 'BATT', 'CLK']);
  const edges = [];
  const unsupported = [];
  const addEdge = (component, pinA, pinB, impedance, source = [0, 0], suffix = '') => {
    const a = nodeOf(pinA); const b = nodeOf(pinB);
    if (a === b) return;
    edges.push({ a, b, impedance, source, label: `${component.label || component.id}${suffix}` });
  };
  for (const component of components) {
    if (component.type === 'GND') continue;
    const componentPins = pins.get(component.id);
    const value = Number(component.value) || 0;
    if (resistorParts.has(component.type)) addEdge(component, componentPins[0], componentPins[1], [value, 0]);
    else if (component.type === 'POT') {
      const wiper = Math.max(0.001, Math.min(0.999, Number(component.wiper ?? 0.5)));
      addEdge(component, componentPins[0], componentPins[2], [value * wiper, 0], [0, 0], 'a');
      addEdge(component, componentPins[2], componentPins[1], [value * (1 - wiper), 0], [0, 0], 'b');
    } else if (voltageSources.has(component.type)) {
      const source = component.type === 'AC' && analysis === 'dc' ? [0, 0] : [value, 0];
      addEdge(component, componentPins[0], componentPins[1], [0, 0], source);
    } else if (component.type === 'C') {
      if (analysis === 'ac' && value > 0) addEdge(component, componentPins[0], componentPins[1], [0, -1 / (2 * Math.PI * frequency * value)]);
    } else if (component.type === 'L') {
      addEdge(component, componentPins[0], componentPins[1], analysis === 'ac' ? [0, 2 * Math.PI * frequency * value] : [0, 0]);
    } else if (component.type === 'SW' || component.type === 'BTN') {
      if (value > 0.5) addEdge(component, componentPins[0], componentPins[1], [0, 0]);
    } else unsupported.push(component.type);
  }
  if (unsupported.length) return { equations: [], reason: `Mesh equations are unavailable for ${[...new Set(unsupported)].join(', ')}.` };
  const parent = new Map();
  const find = (node) => {
    if (!parent.has(node)) parent.set(node, node);
    if (parent.get(node) !== node) parent.set(node, find(parent.get(node)));
    return parent.get(node);
  };
  const join = (a, b) => { const rootA = find(a); const rootB = find(b); if (rootA !== rootB) parent.set(rootA, rootB); };
  const tree = new Map();
  const chords = [];
  edges.forEach((edge, index) => {
    if (find(edge.a) !== find(edge.b)) {
      join(edge.a, edge.b);
      if (!tree.has(edge.a)) tree.set(edge.a, []);
      if (!tree.has(edge.b)) tree.set(edge.b, []);
      tree.get(edge.a).push({ node: edge.b, edgeIndex: index });
      tree.get(edge.b).push({ node: edge.a, edgeIndex: index });
    } else chords.push(index);
  });
  const cycles = [];
  for (const chordIndex of chords) {
    const chord = edges[chordIndex];
    const queue = [chord.b]; const previous = new Map([[chord.b, null]]);
    for (let cursor = 0; cursor < queue.length && !previous.has(chord.a); cursor += 1) {
      const node = queue[cursor];
      for (const next of tree.get(node) || []) {
        if (previous.has(next.node)) continue;
        previous.set(next.node, { node, edgeIndex: next.edgeIndex }); queue.push(next.node);
      }
    }
    if (!previous.has(chord.a)) continue;
    const cycle = new Map([[chordIndex, 1]]);
    let node = chord.a;
    while (node !== chord.b) {
      const step = previous.get(node); const edge = edges[step.edgeIndex];
      cycle.set(step.edgeIndex, edge.a === step.node && edge.b === node ? 1 : -1);
      node = step.node;
    }
    cycles.push(cycle);
  }
  const equations = cycles.map((cycle, row) => {
    const terms = [];
    let rhs = [0, 0];
    for (let column = 0; column < cycles.length; column += 1) {
      let coefficient = [0, 0];
      for (const [edgeIndex, sign] of cycle) {
        const otherSign = cycles[column].get(edgeIndex) || 0;
        if (otherSign) coefficient = add(coefficient, [edges[edgeIndex].impedance[0] * sign * otherSign, edges[edgeIndex].impedance[1] * sign * otherSign]);
      }
      if (mag(coefficient) > 1e-10) terms.push(`(${formatComplex(coefficient)})·I${column + 1}`);
    }
    for (const [edgeIndex, sign] of cycle) rhs = add(rhs, [edges[edgeIndex].source[0] * sign, edges[edgeIndex].source[1] * sign]);
    return `Mesh ${row + 1}: ${terms.join(' + ') || '0'} = ${formatComplex(rhs)}`;
  });
  return { equations, reason: cycles.length ? '' : 'No independent closed loops were found.' };
}

const SUPPORTED_COMPONENT_TYPES = new Set(['GND', 'V', 'AC', 'BATT', 'CLK', 'I', 'VCVS', 'VCCS', 'CCCS', 'CCVS', 'R', 'FUSE', 'NTC', 'LDR', 'LAMP', 'MOTOR', 'BUZZER', 'C', 'L', 'SW', 'BTN', 'POT']);
const VOLTAGE_SOURCE_TYPES = new Set(['V', 'AC', 'BATT', 'CLK']);
const RESISTOR_TYPES = new Set(['R', 'FUSE', 'NTC', 'LDR', 'LAMP', 'MOTOR', 'BUZZER']);
const DEPENDENT_SOURCE_TYPES = new Set(['VCVS', 'VCCS', 'CCCS', 'CCVS']);

function validateCircuitForSolver(alignedCircuit) {
  const components = Array.isArray(alignedCircuit.components) ? alignedCircuit.components : [];
  const wires = Array.isArray(alignedCircuit.wires) ? alignedCircuit.wires : [];
  if (!components.length) throw new Error('Add components before running a simulation.');
  const unsupported = [...new Set(components.filter((component) => !SUPPORTED_COMPONENT_TYPES.has(component.type)).map((component) => component.type))];
  if (unsupported.length) throw new Error(`No electrical model is available yet for ${unsupported.join(', ')}. These symbols can be placed and wired, but remove them to simulate.`);
  return { components, wires };
}

function solveMnaSystem(components, wires, { analysis = 'dc', frequency = 1000, passiveOnly = false, testInjection = null } = {}) {
  const { pins, nodeOf, nodeCount, locations, terminalNodes, wireNodes, hasGround } = buildNodes(components, wires);
  const sources = components.filter((c) => VOLTAGE_SOURCE_TYPES.has(c.type) || ['VCVS', 'CCVS'].includes(c.type) || (analysis === 'dc' && c.type === 'L') || (['SW', 'BTN'].includes(c.type) && Number(c.value) > 0.5));
  const controlBranches = components.filter((c) => ['CCCS', 'CCVS'].includes(c.type) && c.controlMode !== 'reference');
  const size = nodeCount + sources.length + controlBranches.length;
  if (!size) throw new Error('The circuit has no electrical nodes.');
  const matrix = Array.from({ length: size }, () => Array.from({ length: size }, () => [...C0]));
  const rhs = Array.from({ length: size }, () => [...C0]);
  const stampAdmittance = (a, b, y) => {
    if (a >= 0) matrix[a][a] = add(matrix[a][a], y);
    if (b >= 0) matrix[b][b] = add(matrix[b][b], y);
    if (a >= 0 && b >= 0) {
      matrix[a][b] = sub(matrix[a][b], y);
      matrix[b][a] = sub(matrix[b][a], y);
    }
  };
  const stampCurrent = (a, b, value) => {
    if (a >= 0) rhs[a] = sub(rhs[a], value);
    if (b >= 0) rhs[b] = add(rhs[b], value);
  };
  const branchIndex = new Map(sources.map((c, i) => [c.id, nodeCount + i]));
  const controlBranchIndex = new Map(controlBranches.map((c, i) => [c.id, nodeCount + sources.length + i]));
  const componentById = new Map(components.map((component) => [component.id, component]));
  const isReferenceCurrentAvailable = (reference) => Boolean(reference && (
    VOLTAGE_SOURCE_TYPES.has(reference.type) || ['VCVS', 'CCVS', 'I'].includes(reference.type)
    || (analysis === 'dc' && reference.type === 'L')
    || (['SW', 'BTN'].includes(reference.type) && Number(reference.value) > 0.5)
  ));
  for (const component of components.filter((item) => DEPENDENT_SOURCE_TYPES.has(item.type) && item.controlMode === 'reference')) {
    const reference = componentById.get(component.controlReferenceId);
    if (!reference || reference.id === component.id) throw new Error(`${component.label || component.type} needs a different circuit element selected for its control reference.`);
    if (['CCCS', 'CCVS'].includes(component.type) && !isReferenceCurrentAvailable(reference)) {
      throw new Error(`${component.label || component.type} needs a referenced element with a defined branch current (for example a voltage source).`);
    }
    if (['VCVS', 'VCCS'].includes(component.type) && (pins.get(reference.id)?.length || 0) < 2) {
      throw new Error(`${component.label || component.type} needs a control reference with at least two pins.`);
    }
  }
  const stampVoltageBranch = (a, b, k) => {
    if (a >= 0) { matrix[a][k] = add(matrix[a][k], [1, 0]); matrix[k][a] = add(matrix[k][a], [1, 0]); }
    if (b >= 0) { matrix[b][k] = sub(matrix[b][k], [1, 0]); matrix[k][b] = sub(matrix[k][b], [1, 0]); }
  };
  const addControlVoltageToRow = (row, plus, minus, gain) => {
    if (plus >= 0) matrix[row][plus] = sub(matrix[row][plus], [gain, 0]);
    if (minus >= 0) matrix[row][minus] = add(matrix[row][minus], [gain, 0]);
  };
  const addControlVoltageToOutput = (a, b, plus, minus, gain) => {
    if (a >= 0 && plus >= 0) matrix[a][plus] = add(matrix[a][plus], [gain, 0]);
    if (a >= 0 && minus >= 0) matrix[a][minus] = sub(matrix[a][minus], [gain, 0]);
    if (b >= 0 && plus >= 0) matrix[b][plus] = sub(matrix[b][plus], [gain, 0]);
    if (b >= 0 && minus >= 0) matrix[b][minus] = add(matrix[b][minus], [gain, 0]);
  };
  for (const component of components) {
    if (component.type === 'GND') continue;
    const componentPins = pins.get(component.id);
    const [pa, pb] = componentPins;
    const a = nodeOf(pa);
    const b = nodeOf(pb);
    const value = Number(component.value) || 0;
    if (RESISTOR_TYPES.has(component.type)) {
      if (value <= 0) throw new Error(`${component.label || 'Resistor'} must have a resistance above zero.`);
      stampAdmittance(a, b, [1 / value, 0]);
    } else if (component.type === 'POT') {
      if (value <= 0) throw new Error(`${component.label || 'Potentiometer'} must have a resistance above zero.`);
      const wiper = Math.max(0.001, Math.min(0.999, Number(component.wiper ?? 0.5)));
      stampAdmittance(a, nodeOf(componentPins[2]), [1 / (value * wiper), 0]);
      stampAdmittance(nodeOf(componentPins[2]), b, [1 / (value * (1 - wiper)), 0]);
    } else if (component.type === 'C') {
      if (value < 0) throw new Error(`${component.label || 'Capacitor'} must have a non-negative capacitance.`);
      if (analysis === 'ac') stampAdmittance(a, b, [0, 2 * Math.PI * frequency * value]);
    } else if (component.type === 'L') {
      if (analysis === 'ac') {
        if (frequency <= 0 || value <= 0) throw new Error('AC frequency and inductance must be above zero.');
        stampAdmittance(a, b, [0, -1 / (2 * Math.PI * frequency * value)]);
      }
    } else if (component.type === 'I') {
      if (!passiveOnly) stampCurrent(a, b, [value, 0]);
    } else if (component.type === 'VCVS') {
      const reference = component.controlMode === 'reference' ? pins.get(component.controlReferenceId) : null;
      const controlPlus = nodeOf(reference ? reference[0] : componentPins[2]); const controlMinus = nodeOf(reference ? reference[1] : componentPins[3]);
      const k = branchIndex.get(component.id);
      stampVoltageBranch(a, b, k);
      addControlVoltageToRow(k, controlPlus, controlMinus, value);
    } else if (component.type === 'VCCS') {
      const reference = component.controlMode === 'reference' ? pins.get(component.controlReferenceId) : null;
      const controlPlus = nodeOf(reference ? reference[0] : componentPins[2]); const controlMinus = nodeOf(reference ? reference[1] : componentPins[3]);
      addControlVoltageToOutput(a, b, controlPlus, controlMinus, value);
    } else if (component.type === 'CCCS' || component.type === 'CCVS') {
      if (component.controlMode === 'reference') {
        const reference = componentById.get(component.controlReferenceId);
        const referenceK = branchIndex.get(reference.id);
        const sensedCurrent = reference.type === 'I' ? (passiveOnly ? 0 : Number(reference.value) || 0) : null;
        if (component.type === 'CCVS') {
          const k = branchIndex.get(component.id);
          stampVoltageBranch(a, b, k);
          if (referenceK !== undefined) matrix[k][referenceK] = sub(matrix[k][referenceK], [value, 0]);
          else rhs[k] = [value * sensedCurrent, 0];
        } else if (referenceK !== undefined) {
          if (a >= 0) matrix[a][referenceK] = add(matrix[a][referenceK], [value, 0]);
          if (b >= 0) matrix[b][referenceK] = sub(matrix[b][referenceK], [value, 0]);
        } else if (!passiveOnly) stampCurrent(a, b, [value * sensedCurrent, 0]);
      } else {
        const controlPlus = nodeOf(componentPins[2]); const controlMinus = nodeOf(componentPins[3]);
        const controlK = controlBranchIndex.get(component.id);
        stampVoltageBranch(controlPlus, controlMinus, controlK);
        if (component.type === 'CCVS') {
          const k = branchIndex.get(component.id);
          stampVoltageBranch(a, b, k);
          matrix[k][controlK] = sub(matrix[k][controlK], [value, 0]);
        } else {
          if (a >= 0) matrix[a][controlK] = add(matrix[a][controlK], [value, 0]);
          if (b >= 0) matrix[b][controlK] = sub(matrix[b][controlK], [value, 0]);
        }
      }
    } else if (['SW', 'BTN'].includes(component.type) && value <= 0.5) {
      // Open switch: no branch stamp.
    } else if (VOLTAGE_SOURCE_TYPES.has(component.type) || (analysis === 'dc' && component.type === 'L') || ['SW', 'BTN'].includes(component.type)) {
      const k = branchIndex.get(component.id);
      stampVoltageBranch(a, b, k);
      const sourceValue = passiveOnly || (component.type === 'AC' && analysis === 'dc') ? 0 : value;
      rhs[k] = VOLTAGE_SOURCE_TYPES.has(component.type) ? [sourceValue, 0] : [...C0];
    }
  }
  if (testInjection) {
    const nodeFor = (probe, point) => {
      if (probe.wireId) {
        const hit = wireNodes.find((item) => item.wireId === probe.wireId)?.nodeIndex;
        if (Number.isInteger(hit)) return hit;
      } else {
        const hit = terminalNodes.find((item) => item.componentId === probe.componentId && item.pinIndex === probe.pinIndex)?.nodeIndex;
        if (Number.isInteger(hit)) return hit;
      }
      if (point) {
        for (const [nodeIndex, pts] of locations.entries()) {
          if (pts.some((pt) => Math.hypot(pt.x - point.x, pt.y - point.y) <= 1.2)) return nodeIndex;
        }
      }
      return undefined;
    };
    const nodeA = nodeFor(testInjection.probeA, testInjection.pointA);
    const nodeB = nodeFor(testInjection.probeB, testInjection.pointB);
    if (!Number.isInteger(nodeA) || !Number.isInteger(nodeB)) throw new Error('A probe is no longer attached to a circuit node.');
    stampCurrent(nodeB, nodeA, [1, 0]);
  }
  const solution = solveLinear(matrix, rhs);
  return { solution, pins, nodeOf, nodeCount, locations, terminalNodes, wireNodes, hasGround, sources, controlBranches, branchIndex, controlBranchIndex, componentById, matrix, rhs };
}

function computeComponentResults(model, components, analysis, frequency) {
  const { solution, pins, nodeOf, branchIndex, controlBranchIndex, componentById } = model;
  const voltage = (node) => node < 0 ? [...C0] : solution[node];
  return components.map((component) => {
    if (component.type === 'GND') return { id: component.id, value: 0, voltage: 0, voltagePhase: 0, current: 0, currentReal: 0, currentImaginary: 0, terminalCurrents: [[0, 0]], activePower: 0, reactivePower: 0, apparentPower: 0, phase: 0 };
    const componentPins = pins.get(component.id);
    const [pa, pb] = componentPins;
    const a = nodeOf(pa);
    const b = nodeOf(pb);
    const v = sub(voltage(a), voltage(b));
    const controlReferencePins = component.controlMode === 'reference' ? pins.get(component.controlReferenceId) : null;
    const controlVoltage = controlReferencePins
      ? sub(voltage(nodeOf(controlReferencePins[0])), voltage(nodeOf(controlReferencePins[1])))
      : componentPins.length > 3 ? sub(voltage(nodeOf(componentPins[2])), voltage(nodeOf(componentPins[3]))) : [...C0];
    const controlReference = component.controlMode === 'reference' ? componentById.get(component.controlReferenceId) : null;
    const controlCurrent = controlReference
      ? controlReference.type === 'I' ? [Number(controlReference.value) || 0, 0] : branchIndex.has(controlReference.id) ? solution[branchIndex.get(controlReference.id)] : [...C0]
      : controlBranchIndex.has(component.id) ? solution[controlBranchIndex.get(component.id)] : [...C0];
    let current = [0, 0];
    const value = Number(component.value) || 0;
    let terminalCurrents;
    if (RESISTOR_TYPES.has(component.type)) current = mul(v, [1 / value, 0]);
    else if (component.type === 'POT') {
      const wiper = Math.max(0.001, Math.min(0.999, Number(component.wiper ?? 0.5)));
      current = mul(sub(voltage(a), voltage(nodeOf(pins.get(component.id)[2]))), [1 / (value * wiper), 0]);
      const lowerCurrent = mul(sub(voltage(nodeOf(pins.get(component.id)[2])), voltage(b)), [1 / (value * (1 - wiper)), 0]);
      terminalCurrents = [current, sub([0, 0], lowerCurrent), add(sub([0, 0], current), lowerCurrent)];
    }
    else if (component.type === 'C' && analysis === 'ac') current = mul(v, [0, 2 * Math.PI * frequency * value]);
    else if (component.type === 'L' && analysis === 'ac') current = mul(v, [0, -1 / (2 * Math.PI * frequency * value)]);
    else if (component.type === 'I') current = [value, 0];
    else if (component.type === 'VCCS') current = mul(controlVoltage, [value, 0]);
    else if (component.type === 'CCCS') current = mul(controlCurrent, [value, 0]);
    else if (branchIndex.has(component.id)) current = solution[branchIndex.get(component.id)];
    if (DEPENDENT_SOURCE_TYPES.has(component.type)) {
      terminalCurrents = ['CCCS', 'CCVS'].includes(component.type) && component.controlMode !== 'reference'
        ? [current, sub([0, 0], current), controlCurrent, sub([0, 0], controlCurrent)]
        : [current, sub([0, 0], current), [0, 0], [0, 0]];
    }
    if (!terminalCurrents) terminalCurrents = [current, sub([0, 0], current)];
    return {
      id: component.id, value, voltage: mag(v), voltagePhase: Math.atan2(v[1], v[0]) * 180 / Math.PI,
      voltageReal: v[0], voltageImaginary: v[1], current: mag(current), currentReal: current[0], currentImaginary: current[1],
      terminalCurrents,
      phase: Math.atan2(current[1], current[0]) * 180 / Math.PI,
      activePower: v[0] * current[0] + v[1] * current[1],
      reactivePower: v[1] * current[0] - v[0] * current[1],
      apparentPower: mag(v) * mag(current)
    };
  });
}

const SUPERPOSITION_SOURCE_TYPES = new Set(['V', 'BATT', 'CLK', 'I']);

/**
 * Superposition theorem: for linear circuits with multiple independent sources, the response
 * equals the sum of the responses to each source acting alone (all other independent sources
 * zeroed: voltage sources become shorts, current sources become opens). The combined MNA solve
 * already yields the exact superposed totals; this separates the per-source contributions and
 * verifies they sum back to the combined solution.
 */
function superpositionAnalysis(components, wires, model, { analysis, frequency } = {}) {
  const independentSources = components.filter((component) => (
    (SUPERPOSITION_SOURCE_TYPES.has(component.type) || (component.type === 'AC' && analysis === 'ac'))
    && Number(component.value) !== 0
  ));
  if (independentSources.length < 2) {
    return { applicable: false, reason: independentSources.length ? 'Superposition separates contributions when two or more independent sources are active.' : 'No active independent sources to separate.' };
  }
  if (independentSources.length > 8) {
    return { applicable: false, reason: `Superposition is limited to 8 independent sources; this circuit has ${independentSources.length}.` };
  }
  const contributions = [];
  for (const activeSource of independentSources) {
    const subComponents = components.map((component) => (
      (SUPERPOSITION_SOURCE_TYPES.has(component.type) || component.type === 'AC') && component.id !== activeSource.id
        ? { ...component, value: 0 }
        : component
    ));
    let subModel;
    try {
      subModel = solveMnaSystem(subComponents, wires, { analysis, frequency });
    } catch {
      return { applicable: false, reason: 'A per-source sub-solve did not converge, so contributions were not separated.' };
    }
    contributions.push({
      sourceId: activeSource.id,
      sourceLabel: activeSource.label || activeSource.id,
      sourceType: activeSource.type,
      sourceValue: Number(activeSource.value) || 0,
      nodes: subModel.solution.slice(0, subModel.nodeCount).map((entry, index) => ({ index, real: entry[0], imaginary: entry[1] })),
      components: computeComponentResults(subModel, subComponents, analysis, frequency).map((item) => ({
        id: item.id,
        current: item.current,
        currentReal: item.currentReal,
        currentImaginary: item.currentImaginary
      }))
    });
  }
  let maxError = 0;
  for (let i = 0; i < model.nodeCount; i++) {
    let sumReal = 0;
    let sumImaginary = 0;
    for (const contribution of contributions) {
      const entry = contribution.nodes[i];
      sumReal += entry.real;
      sumImaginary += entry.imaginary;
    }
    maxError = Math.max(maxError, Math.abs(sumReal - model.solution[i][0]), Math.abs(sumImaginary - model.solution[i][1]));
  }
  return {
    applicable: true,
    method: 'Each independent source is solved alone (the others zeroed) and the responses are summed; totals are verified against the combined solve.',
    sources: independentSources.map((component) => ({ id: component.id, label: component.label || component.id, type: component.type, value: Number(component.value) || 0 })),
    contributions,
    verified: maxError < 1e-6,
    maxNodeVoltageError: maxError
  };
}

const timeSourceValue = (component, t, frequency) => {
  const value = Number(component.value) || 0;
  if (component.type === 'AC') return value * Math.sin(2 * Math.PI * frequency * Math.max(t, 0));
  if (component.type === 'CLK') {
    const period = frequency > 0 ? 1 / frequency : 1;
    const phase = (((t / period) % 1) + 1) % 1;
    return phase < 0.5 ? value : 0;
  }
  return value;
};

function exactSingleCapacitorWaveform(components, wires, times, frequency) {
  const capacitors = components.filter((component) => component.type === 'C');
  if (capacitors.length !== 1) return null;
  const capacitor = capacitors[0];
  if (!(Number(capacitor.value) > 0)) return null;
  const supported = new Set([...RESISTOR_TYPES, 'POT', 'GND', 'V', 'AC', 'BATT', 'CLK', 'I', 'SW', 'BTN', 'C']);
  if (components.some((component) => !supported.has(component.type) || (['SW', 'BTN'].includes(component.type) && Number(component.value) <= 0.5))) return null;

  const reversedRotation = ((Number(capacitor.rotation) || 0) + 180) % 360;
  const withOpenCapacitor = (sourceComponents, { clocks = 'low', acAsSine = false } = {}) => sourceComponents.map((component) => {
    if (component.id === capacitor.id) return { ...component, type: 'I', value: 0, rotation: reversedRotation };
    if (component.type === 'CLK') return { ...component, value: clocks === 'high' ? Number(component.value) || 0 : 0 };
    if (component.type === 'AC' && acAsSine) return { ...component, type: 'V' };
    return component;
  });
  const openVoltage = (sourceComponents, options) => {
    const model = solveMnaSystem(withOpenCapacitor(sourceComponents, options), wires, { analysis: 'dc' });
    const [a, b] = model.pins.get(capacitor.id);
    const voltage = (pin) => { const node = model.nodeOf(pin); return node < 0 ? 0 : model.solution[node][0]; };
    return voltage(a) - voltage(b);
  };

  let lowOpen;
  let highOpen;
  let sineAmplitude;
  let resistance;
  try {
    lowOpen = openVoltage(components, { clocks: 'low' });
    highOpen = openVoltage(components, { clocks: 'high' });
    sineAmplitude = openVoltage(components.map((component) => component.type === 'CLK' ? { ...component, value: 0 } : component), { clocks: 'low', acAsSine: true }) - lowOpen;

    const testComponents = components.map((component) => {
      if (component.id === capacitor.id) return { ...component, type: 'V', value: 1, rotation: reversedRotation };
      if (VOLTAGE_SOURCE_TYPES.has(component.type)) return { ...component, value: 0 };
      if (component.type === 'I') return { ...component, value: 0 };
      return component;
    });
    const test = solveMnaSystem(testComponents, wires, { analysis: 'dc' });
    const testCurrent = test.solution[test.branchIndex.get(capacitor.id)]?.[0];
    if (!Number.isFinite(testCurrent) || Math.abs(testCurrent) < 1e-12) return null;
    resistance = 1 / Math.abs(testCurrent);
  } catch {
    return null;
  }
  if (!Number.isFinite(resistance) || resistance <= 1e-12 || resistance > 1e12) return null;

  const tau = resistance * Number(capacitor.value);
  if (!Number.isFinite(tau) || tau <= 0) return null;
  const omega = 2 * Math.PI * Math.max(Number(frequency) || 0, 0);
  const halfPeriod = 1 / (2 * Math.max(Number(frequency) || 1, 1e-9));
  const hasClock = components.some((component) => component.type === 'CLK');
  const advance = (initial, base, from, to) => {
    const interval = to - from;
    if (interval <= 0) return initial;
    const decay = Math.exp(-interval / tau);
    let result = initial * decay + base * (1 - decay);
    if (Math.abs(sineAmplitude) > 1e-14 && omega > 0) {
      const lambda = 1 / tau;
      const phase0 = omega * from;
      const phase1 = omega * to;
      const integral = (lambda * Math.sin(phase1) - omega * Math.cos(phase1)
        - decay * (lambda * Math.sin(phase0) - omega * Math.cos(phase0))) / (lambda * lambda + omega * omega);
      result += lambda * sineAmplitude * integral;
    }
    return result;
  };
  const values = [0];
  for (let index = 1; index < times.length; index += 1) {
    const start = times[index - 1];
    const end = times[index];
    let cursor = start;
    let voltage = values[index - 1];
    let segments = 0;
    while (cursor < end - 1e-15 && segments < 10000) {
      let segmentEnd = end;
      if (hasClock) {
        const edge = (Math.floor(cursor / halfPeriod + 1e-10) + 1) * halfPeriod;
        if (edge > cursor + 1e-15 && edge < segmentEnd) segmentEnd = edge;
      }
      const midpoint = cursor + (segmentEnd - cursor) / 2;
      const phase = (((midpoint * frequency) % 1) + 1) % 1;
      const base = hasClock && phase < 0.5 ? highOpen : hasClock ? lowOpen : lowOpen;
      voltage = advance(voltage, base, cursor, segmentEnd);
      cursor = segmentEnd;
      segments += 1;
    }
    values.push(voltage);
  }
  const currents = times.map((time, index) => {
    const phase = (((time * frequency) % 1) + 1) % 1;
    const base = hasClock && phase < 0.5 ? highOpen : hasClock ? lowOpen : lowOpen;
    return (base + sineAmplitude * Math.sin(omega * time) - values[index]) / resistance;
  });
  return { capacitorId: capacitor.id, voltages: values, currents };
}

/**
 * Transient (time-domain) analysis using implicit backward-Euler companion models:
 * each capacitor becomes a conductance C/dt in parallel with a current source (C/dt)·v_prev,
 * each inductor a conductance dt/L in parallel with a current source i_prev. The MNA matrix
 * is time-invariant, so it is assembled and factored once per step from the same stamp set
 * and only the right-hand side changes. Initial conditions are v_C(0) = 0, i_L(0) = 0.
 * AC sources follow value·sin(2πf·t); CLK sources toggle 0/value at 50% duty at f; V, BATT,
 * and I stay constant. Dependent sources keep their linear stamps at every step.
 */
export function simulateTransient(circuit, { tstop = 0.005, tstep = null, frequency = 1000, maxPoints = 2000 } = {}) {
  const stop = Number(tstop);
  if (!Number.isFinite(stop) || stop <= 0) throw new Error('Transient stop time must be above zero.');
  const alignedCircuit = normalizeCircuitGrid(circuit);
  const { components, wires } = validateCircuitForSolver(alignedCircuit);
  const hasTimeVarying = components.some((component) => component.type === 'AC' || component.type === 'CLK');
  const frequencyValue = Math.max(Number(frequency) || 1000, 1e-9);
  let dt = Number(tstep) || 0;
  if (!Number.isFinite(dt) || dt <= 0) {
    dt = stop / 1000;
    if (hasTimeVarying) dt = Math.min(dt, 1 / (50 * frequencyValue));
    dt = Math.min(dt, stop);
  }
  if (dt <= 0) throw new Error('Transient step must be above zero.');
  if (dt > stop) dt = stop;
  const stepCount = Math.max(1, Math.ceil((stop + 1e-12) / dt));
  const stride = Math.max(1, Math.ceil((stepCount + 1) / maxPoints));

  const { pins, nodeOf, nodeCount, locations, terminalNodes, wireNodes, hasGround } = buildNodes(components, wires);
  const sources = components.filter((c) => VOLTAGE_SOURCE_TYPES.has(c.type) || ['VCVS', 'CCVS'].includes(c.type) || (['SW', 'BTN'].includes(c.type) && Number(c.value) > 0.5));
  const controlBranches = components.filter((c) => ['CCCS', 'CCVS'].includes(c.type) && c.controlMode !== 'reference');
  const size = nodeCount + sources.length + controlBranches.length;
  if (!size) throw new Error('The circuit has no electrical nodes.');
  const branchIndex = new Map(sources.map((c, i) => [c.id, nodeCount + i]));
  const controlBranchIndex = new Map(controlBranches.map((c, i) => [c.id, nodeCount + sources.length + i]));
  const componentById = new Map(components.map((component) => [component.id, component]));

  const matrix = Array.from({ length: size }, () => Array.from({ length: size }, () => [...C0]));
  const stampAdmittance = (a, b, y) => {
    if (a >= 0) matrix[a][a] = add(matrix[a][a], y);
    if (b >= 0) matrix[b][b] = add(matrix[b][b], y);
    if (a >= 0 && b >= 0) {
      matrix[a][b] = sub(matrix[a][b], y);
      matrix[b][a] = sub(matrix[b][a], y);
    }
  };
  const stampVoltageBranch = (a, b, k) => {
    if (a >= 0) { matrix[a][k] = add(matrix[a][k], [1, 0]); matrix[k][a] = add(matrix[k][a], [1, 0]); }
    if (b >= 0) { matrix[b][k] = sub(matrix[b][k], [1, 0]); matrix[k][b] = sub(matrix[k][b], [1, 0]); }
  };
  const addControlVoltageToRow = (row, plus, minus, gain) => {
    if (plus >= 0) matrix[row][plus] = sub(matrix[row][plus], [gain, 0]);
    if (minus >= 0) matrix[row][minus] = add(matrix[row][minus], [gain, 0]);
  };
  const addControlVoltageToOutput = (a, b, plus, minus, gain) => {
    if (a >= 0 && plus >= 0) matrix[a][plus] = add(matrix[a][plus], [gain, 0]);
    if (a >= 0 && minus >= 0) matrix[a][minus] = sub(matrix[a][minus], [gain, 0]);
    if (b >= 0 && plus >= 0) matrix[b][plus] = sub(matrix[b][plus], [gain, 0]);
    if (b >= 0 && minus >= 0) matrix[b][minus] = add(matrix[b][minus], [gain, 0]);
  };

  const capacitors = [];
  const inductors = [];
  const currentSources = [];
  for (const component of components) {
    if (component.type === 'GND') continue;
    const componentPins = pins.get(component.id);
    const [pa, pb] = componentPins;
    const a = nodeOf(pa);
    const b = nodeOf(pb);
    const value = Number(component.value) || 0;
    if (RESISTOR_TYPES.has(component.type)) {
      if (value <= 0) throw new Error(`${component.label || 'Resistor'} must have a resistance above zero.`);
      stampAdmittance(a, b, [1 / value, 0]);
    } else if (component.type === 'POT') {
      if (value <= 0) throw new Error(`${component.label || 'Potentiometer'} must have a resistance above zero.`);
      const wiper = Math.max(0.001, Math.min(0.999, Number(component.wiper ?? 0.5)));
      stampAdmittance(a, nodeOf(componentPins[2]), [1 / (value * wiper), 0]);
      stampAdmittance(nodeOf(componentPins[2]), b, [1 / (value * (1 - wiper)), 0]);
    } else if (component.type === 'C') {
      if (value <= 0) throw new Error(`${component.label || 'Capacitor'} must have a capacitance above zero for transient analysis.`);
      capacitors.push({ component, a, b, conductance: value / dt, voltage: 0 });
      stampAdmittance(a, b, [value / dt, 0]);
    } else if (component.type === 'L') {
      if (value <= 0) throw new Error(`${component.label || 'Inductor'} must have an inductance above zero for transient analysis.`);
      inductors.push({ component, a, b, conductance: dt / value, current: 0 });
      stampAdmittance(a, b, [dt / value, 0]);
    } else if (component.type === 'I') {
      currentSources.push({ component, a, b, value });
    } else if (component.type === 'VCVS') {
      const reference = component.controlMode === 'reference' ? pins.get(component.controlReferenceId) : null;
      const controlPlus = nodeOf(reference ? reference[0] : componentPins[2]);
      const controlMinus = nodeOf(reference ? reference[1] : componentPins[3]);
      const k = branchIndex.get(component.id);
      stampVoltageBranch(a, b, k);
      addControlVoltageToRow(k, controlPlus, controlMinus, value);
    } else if (component.type === 'VCCS') {
      const reference = component.controlMode === 'reference' ? pins.get(component.controlReferenceId) : null;
      const controlPlus = nodeOf(reference ? reference[0] : componentPins[2]);
      const controlMinus = nodeOf(reference ? reference[1] : componentPins[3]);
      addControlVoltageToOutput(a, b, controlPlus, controlMinus, value);
    } else if (component.type === 'CCCS' || component.type === 'CCVS') {
      if (component.controlMode === 'reference') {
        const reference = componentById.get(component.controlReferenceId);
        if (reference?.type === 'I') {
          if (component.type === 'CCVS') stampVoltageBranch(a, b, branchIndex.get(component.id));
          // rhs-driven at each step
        } else {
          const referenceK = branchIndex.get(reference?.id);
          if (referenceK === undefined) throw new Error(`${component.label || component.type} needs a referenced element with a defined branch current.`);
          if (component.type === 'CCVS') {
            const k = branchIndex.get(component.id);
            stampVoltageBranch(a, b, k);
            matrix[k][referenceK] = sub(matrix[k][referenceK], [value, 0]);
          } else {
            if (a >= 0) matrix[a][referenceK] = add(matrix[a][referenceK], [value, 0]);
            if (b >= 0) matrix[b][referenceK] = sub(matrix[b][referenceK], [value, 0]);
          }
        }
      } else {
        const controlPlus = nodeOf(componentPins[2]);
        const controlMinus = nodeOf(componentPins[3]);
        const controlK = controlBranchIndex.get(component.id);
        stampVoltageBranch(controlPlus, controlMinus, controlK);
        if (component.type === 'CCVS') {
          const k = branchIndex.get(component.id);
          stampVoltageBranch(a, b, k);
          matrix[k][controlK] = sub(matrix[k][controlK], [value, 0]);
        } else {
          if (a >= 0) matrix[a][controlK] = add(matrix[a][controlK], [value, 0]);
          if (b >= 0) matrix[b][controlK] = sub(matrix[b][controlK], [value, 0]);
        }
      }
    } else if (['SW', 'BTN'].includes(component.type) && value > 0.5) {
      stampVoltageBranch(a, b, branchIndex.get(component.id));
    } else if (VOLTAGE_SOURCE_TYPES.has(component.type)) {
      stampVoltageBranch(a, b, branchIndex.get(component.id));
    }
  }

  const times = [];
  const nodeSamples = Array.from({ length: nodeCount }, () => []);
  const componentSamples = components.filter((c) => c.type !== 'GND').map((c) => ({ id: c.id, label: c.label || c.id, type: c.type, samples: [] }));
  const componentVoltageSamples = components.filter((c) => c.type !== 'GND').map((c) => ({ id: c.id, label: c.label || c.id, type: c.type, samples: [] }));
  const sampleIndex = new Map(componentSamples.map((entry, index) => [entry.id, index]));
  let lastNodeVoltages = Array.from({ length: nodeCount }, () => 0);
  let lastComponentCurrents = new Map();
  let lastComponentVoltages = new Map();

  for (let step = 0; step <= stepCount; step++) {
    const t = Math.min(step * dt, stop);
    const rhs = Array.from({ length: size }, () => [...C0]);
    const stampCurrent = (a, b, val) => {
      if (a >= 0) rhs[a] = sub(rhs[a], [val, 0]);
      if (b >= 0) rhs[b] = add(rhs[b], [val, 0]);
    };
    for (const component of components) {
      if (VOLTAGE_SOURCE_TYPES.has(component.type)) {
        const k = branchIndex.get(component.id);
        rhs[k] = [timeSourceValue(component, t, frequencyValue), 0];
      } else if (component.type === 'I') {
        const componentPins = pins.get(component.id);
        stampCurrent(nodeOf(componentPins[0]), nodeOf(componentPins[1]), timeSourceValue(component, t, frequencyValue));
      } else if (['CCCS', 'CCVS'].includes(component.type) && component.controlMode === 'reference') {
        const reference = componentById.get(component.controlReferenceId);
        if (reference?.type === 'I') {
          const sensed = timeSourceValue(reference, t, frequencyValue);
          const componentPins = pins.get(component.id);
          const a = nodeOf(componentPins[0]);
          const b = nodeOf(componentPins[1]);
          const value = Number(component.value) || 0;
          if (component.type === 'CCVS') rhs[branchIndex.get(component.id)] = [value * sensed, 0];
          else stampCurrent(a, b, value * sensed);
        }
      }
    }
    for (const cap of capacitors) {
      // companion current source (C/dt)·v_prev, directed b -> a so it injects into the positive node
      if (cap.a >= 0) rhs[cap.a] = add(rhs[cap.a], [cap.conductance * cap.voltage, 0]);
      if (cap.b >= 0) rhs[cap.b] = sub(rhs[cap.b], [cap.conductance * cap.voltage, 0]);
    }
    for (const ind of inductors) {
      stampCurrent(ind.a, ind.b, ind.current);
    }

    const solution = solveLinear(matrix, rhs);
    const nodeVoltage = (node) => node < 0 ? 0 : solution[node][0];

    if (step % stride === 0 || step === stepCount) {
      times.push(Number(t.toPrecision(10)));
      for (let i = 0; i < nodeCount; i++) nodeSamples[i].push(nodeVoltage(i));
      const currents = new Map();
      const voltages = new Map();
      for (const component of components) {
        if (component.type === 'GND') continue;
        const componentPins = pins.get(component.id);
        const a = nodeOf(componentPins[0]);
        const b = nodeOf(componentPins[1]);
        const v = nodeVoltage(a) - nodeVoltage(b);
        voltages.set(component.id, v);
        componentVoltageSamples[sampleIndex.get(component.id)].samples.push(v);
        const value = Number(component.value) || 0;
        let current = 0;
        if (RESISTOR_TYPES.has(component.type)) current = v / value;
        else if (component.type === 'POT') {
          const wiper = Math.max(0.001, Math.min(0.999, Number(component.wiper ?? 0.5)));
          current = (nodeVoltage(a) - nodeVoltage(nodeOf(componentPins[2]))) / (value * wiper);
        } else if (component.type === 'C') current = (value / dt) * (v - (capacitors.find((c) => c.component.id === component.id)?.voltage ?? 0));
        else if (component.type === 'L') current = inductors.find((c) => c.component.id === component.id)?.current ?? 0;
        else if (component.type === 'I') current = timeSourceValue(component, t, frequencyValue);
        else if (component.type === 'VCCS') {
          const reference = component.controlMode === 'reference' ? pins.get(component.controlReferenceId) : null;
          const controlPlus = nodeOf(reference ? reference[0] : componentPins[2]);
          const controlMinus = nodeOf(reference ? reference[1] : componentPins[3]);
          current = value * (nodeVoltage(controlPlus) - nodeVoltage(controlMinus));
        } else if (component.type === 'CCCS') {
          const reference = component.controlMode === 'reference' ? componentById.get(component.controlReferenceId) : null;
          if (reference?.type === 'I') current = value * timeSourceValue(reference, t, frequencyValue);
          else if (reference) current = value * solution[branchIndex.get(reference.id)]?.[0] * 0; // not tracked: control-branch unknown
          else current = value * (solution[controlBranchIndex.get(component.id)]?.[0] ?? 0);
        } else if (branchIndex.has(component.id)) current = solution[branchIndex.get(component.id)]?.[0] ?? 0;
        currents.set(component.id, current);
        const entry = componentSamples[sampleIndex.get(component.id)];
        entry.samples.push(current);
      }
      lastComponentCurrents = currents;
      lastComponentVoltages = voltages;
      lastNodeVoltages = Array.from({ length: nodeCount }, (_, i) => nodeVoltage(i));
    }

    // advance reactive state
    for (const cap of capacitors) cap.voltage = nodeVoltage(cap.a) - nodeVoltage(cap.b);
    for (const ind of inductors) ind.current = ind.current + ind.conductance * (nodeVoltage(ind.a) - nodeVoltage(ind.b));
  }

  // A single capacitor in a linear resistive network is a first-order RC system.
  // Use its closed-form exponential response (including square-wave clock edges and
  // sinusoidal forcing) so the displayed capacitor trace is not an Euler-shaped guess.
  const exactCapacitor = exactSingleCapacitorWaveform(components, wires, times, frequencyValue);
  if (exactCapacitor) {
    const voltageTrace = componentVoltageSamples[sampleIndex.get(exactCapacitor.capacitorId)];
    const currentTrace = componentSamples[sampleIndex.get(exactCapacitor.capacitorId)];
    voltageTrace.samples = exactCapacitor.voltages;
    currentTrace.samples = exactCapacitor.currents;
    lastComponentVoltages.set(exactCapacitor.capacitorId, exactCapacitor.voltages.at(-1) ?? 0);
    lastComponentCurrents.set(exactCapacitor.capacitorId, exactCapacitor.currents.at(-1) ?? 0);
  }

  const nodeVoltages = [
    { node: hasGround ? 'GND' : 'REF', index: -1, voltage: 0, phase: 0, real: 0, imaginary: 0, locations: locations.get(-1) || [] },
    ...nodeSamples.map((samples, i) => ({
      node: `N${i + 1}`, index: i, voltage: samples.at(-1) ?? 0, phase: 0, real: lastNodeVoltages[i] ?? 0, imaginary: 0, locations: locations.get(i) || []
    }))
  ];
  const finalCurrents = components.map((component) => ({
    id: component.id,
    value: Number(component.value) || 0,
    voltage: lastComponentVoltages.get(component.id) ?? 0,
    voltagePhase: 0,
    current: Math.abs(lastComponentCurrents.get(component.id) ?? 0),
    currentReal: lastComponentCurrents.get(component.id) ?? 0,
    currentImaginary: 0,
    phase: 0,
    terminalCurrents: [[lastComponentCurrents.get(component.id) ?? 0, 0], [-(lastComponentCurrents.get(component.id) ?? 0), 0]],
    activePower: 0, reactivePower: 0, apparentPower: 0
  }));
  return {
    analysis: 'tran', frequency: frequencyValue, tstop: stop, tstep: dt, steps: stepCount, points: times.length,
    times, nodeTraces: nodeSamples.map((samples, i) => ({ node: `N${i + 1}`, index: i, samples })),
    componentTraces: componentSamples, componentVoltageTraces: componentVoltageSamples,
    components: finalCurrents, nodes: nodeVoltages, terminalNodes, wireNodes,
    superposition: { applicable: false, reason: 'Superposition contributions are available for DC and AC analyses.' },
    equations: { nodal: [], mesh: [], meshReason: 'Mesh equations are generated for DC and AC analyses only.' }
  };
}

export function simulateCircuit(circuit, { analysis = 'dc', frequency = 1000, tstop, tstep } = {}) {
  if (!['dc', 'ac', 'tran'].includes(analysis)) throw new Error('Analysis must be DC, AC, or transient.');
  if (analysis === 'tran') return simulateTransient(circuit, { tstop, tstep, frequency });
  if (analysis === 'ac' && (!Number.isFinite(Number(frequency)) || Number(frequency) <= 0)) throw new Error('AC frequency must be above zero.');
  const alignedCircuit = normalizeCircuitGrid(circuit);
  const { components, wires } = validateCircuitForSolver(alignedCircuit);
  const model = solveMnaSystem(components, wires, { analysis, frequency });
  const { solution, pins, nodeOf, nodeCount, locations, terminalNodes, wireNodes, hasGround, sources, controlBranches, matrix, rhs } = model;
  const results = computeComponentResults(model, components, analysis, frequency);
  const superposition = superpositionAnalysis(components, wires, model, { analysis, frequency });
  const nodeVoltages = [
    { node: hasGround ? 'GND' : 'REF', index: -1, voltage: 0, phase: 0, real: 0, imaginary: 0, locations: locations.get(-1) || [] },
    ...Array.from({ length: nodeCount }, (_, i) => ({ node: `N${i + 1}`, index: i, voltage: mag(solution[i]), phase: Math.atan2(solution[i][1], solution[i][0]) * 180 / Math.PI, real: solution[i][0], imaginary: solution[i][1], locations: locations.get(i) || [] }))
  ];
  const variables = [
    ...Array.from({ length: nodeCount }, (_, index) => `V(N${index + 1})`),
    ...sources.map((component) => `I(${component.label || component.id})`),
    ...controlBranches.map((component) => `Ictrl(${component.label || component.id})`)
  ];
  const nodalEquations = matrix.map((row, rowIndex) => {
    const terms = row.flatMap((coefficient, columnIndex) => mag(coefficient) > 1e-10 ? [`(${formatComplex(coefficient)})·${variables[columnIndex]}`] : []);
    const kind = rowIndex < nodeCount ? 'KCL' : 'Source constraint';
    return `${kind} ${rowIndex < nodeCount ? rowIndex + 1 : rowIndex - nodeCount + 1}: ${terms.join(' + ') || '0'} = ${formatComplex(rhs[rowIndex])}`;
  });
  const mesh = meshEquationsFor(components, pins, nodeOf, analysis, frequency);
  return {
    analysis, frequency: analysis === 'ac' ? frequency : null, components: results, nodes: nodeVoltages,
    terminalNodes, wireNodes, superposition,
    equations: { nodal: nodalEquations, mesh: mesh.equations, meshReason: mesh.reason }
  };
}

/**
 * Measures DC equivalent resistance between two probes with independent sources deactivated.
 * Isolates the conductive subnetwork containing the probes so floating parts can also be measured.
 */
export function measureResistance(circuit, probeA, probeB) {
  const alignedCircuit = normalizeCircuitGrid(circuit);
  const { components, wires } = validateCircuitForSolver(alignedCircuit);
  const { pins, nodeOf, terminalNodes, wireNodes, hasGround } = buildNodes(components, wires);
  const resolveProbe = (probe) => {
    if (!probe) return null;
    if (probe.wireId) {
      const wire = wires.find((item) => item.id === probe.wireId);
      const wireNode = wireNodes.find((item) => item.wireId === probe.wireId);
      if (!wire || !wireNode) return null;
      return { nodeIndex: wireNode.nodeIndex, point: { x: Number(wire.x1), y: Number(wire.y1) } };
    }
    const terminal = terminalNodes.find((item) => item.componentId === probe.componentId && item.pinIndex === probe.pinIndex);
    return terminal ? { nodeIndex: terminal.nodeIndex, point: { x: terminal.x, y: terminal.y } } : null;
  };
  const resolvedA = resolveProbe(probeA);
  const resolvedB = resolveProbe(probeB);
  if (!resolvedA || !resolvedB) return { error: 'A probe is no longer attached to a circuit node.' };
  if (resolvedA.nodeIndex === resolvedB.nodeIndex) return { resistance: 0 };

  const adjacency = new Map();
  const link = (a, b) => {
    if (!Number.isInteger(a) || !Number.isInteger(b)) return;
    if (!adjacency.has(a)) adjacency.set(a, new Set());
    if (!adjacency.has(b)) adjacency.set(b, new Set());
    adjacency.get(a).add(b);
    adjacency.get(b).add(a);
  };
  const componentById = new Map(components.map((component) => [component.id, component]));
  for (const component of components) {
    if (component.type === 'GND' || component.type === 'C' || component.type === 'I') continue;
    if (['SW', 'BTN'].includes(component.type) && Number(component.value) <= 0.5) continue;
    const componentPins = pins.get(component.id);
    if (!componentPins?.length) continue;
    const activePins = DEPENDENT_SOURCE_TYPES.has(component.type) && component.controlMode === 'reference'
      ? componentPins.slice(0, 2)
      : componentPins;
    const first = nodeOf(activePins[0]);
    for (let i = 1; i < activePins.length; i += 1) link(first, nodeOf(activePins[i]));
    if (DEPENDENT_SOURCE_TYPES.has(component.type) && component.controlMode === 'reference') {
      const refPins = pins.get(component.controlReferenceId);
      if (refPins?.length) link(first, nodeOf(refPins[0]));
    }
  }
  const reachable = new Set([resolvedA.nodeIndex]);
  const queue = [resolvedA.nodeIndex];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    for (const next of adjacency.get(queue[cursor]) || []) {
      if (!reachable.has(next)) { reachable.add(next); queue.push(next); }
    }
  }
  if (!reachable.has(resolvedB.nodeIndex)) return { error: 'Open circuit (OL)' };

  const islandHasGround = hasGround && reachable.has(-1);
  const includedIds = new Set();
  for (const component of components) {
    if (component.type === 'GND') {
      if (islandHasGround) includedIds.add(component.id);
      continue;
    }
    const componentPins = pins.get(component.id) || [];
    const isOpenElement = component.type === 'C' || component.type === 'I' || (['SW', 'BTN'].includes(component.type) && Number(component.value) <= 0.5);
    if (isOpenElement) {
      if (componentPins.length && componentPins.every((pin) => reachable.has(nodeOf(pin)))) includedIds.add(component.id);
      continue;
    }
    const touches = componentPins.some((pin, pinIndex) => {
      const unused = DEPENDENT_SOURCE_TYPES.has(component.type) && component.controlMode === 'reference' && pinIndex >= 2;
      return !unused && reachable.has(nodeOf(pin));
    });
    if (touches) includedIds.add(component.id);
  }
  for (const id of [...includedIds]) {
    const component = componentById.get(id);
    if (component?.controlMode === 'reference' && component.controlReferenceId) {
      const ref = componentById.get(component.controlReferenceId);
      if (ref) includedIds.add(ref.id);
    }
  }
  const islandComponents = components.filter((component) => includedIds.has(component.id));
  if (!islandHasGround) {
    islandComponents.push({ id: '__meter_gnd__', type: 'GND', label: 'GND', value: 0, x: resolvedB.point.x, y: resolvedB.point.y, rotation: 0 });
  }
  const islandWires = wires.filter((_, index) => reachable.has(wireNodes[index]?.nodeIndex));

  try {
    const solved = solveMnaSystem(islandComponents, islandWires, {
      analysis: 'dc',
      frequency: 1000,
      passiveOnly: true,
      testInjection: { probeA, probeB, pointA: resolvedA.point, pointB: resolvedB.point }
    });
    const nodeFor = (probe, point) => {
      if (probe.wireId) {
        const hit = solved.wireNodes.find((item) => item.wireId === probe.wireId)?.nodeIndex;
        if (Number.isInteger(hit)) return hit;
      } else {
        const hit = solved.terminalNodes.find((item) => item.componentId === probe.componentId && item.pinIndex === probe.pinIndex)?.nodeIndex;
        if (Number.isInteger(hit)) return hit;
      }
      if (point) {
        for (const [nodeIndex, pts] of solved.locations.entries()) {
          if (pts.some((pt) => Math.hypot(pt.x - point.x, pt.y - point.y) <= 1.2)) return nodeIndex;
        }
      }
      return undefined;
    };
    const finalA = nodeFor(probeA, resolvedA.point);
    const finalB = nodeFor(probeB, resolvedB.point);
    const vA = finalA < 0 ? 0 : solved.solution[finalA][0];
    const vB = finalB < 0 ? 0 : solved.solution[finalB][0];
    const resistance = vA - vB;
    if (!Number.isFinite(resistance) || Math.abs(resistance) > 1e11) return { error: 'Open circuit (OL)' };
    return { resistance: Math.abs(resistance) < 1e-9 ? 0 : resistance };
  } catch {
    return { error: 'Open circuit (OL)' };
  }
}

/**
 * Computes exact branch current along the clicked segment of a wire using node wire-tree KCL.
 */
export function measureWireCurrent(circuit, wireId, clickPoint = null, { analysis = 'dc', frequency = 1000 } = {}) {
  const alignedCircuit = normalizeCircuitGrid(circuit);
  const solution = simulateCircuit(alignedCircuit, { analysis, frequency });
  const wireIndex = alignedCircuit.wires.findIndex((wire) => wire.id === wireId);
  if (wireIndex < 0) return { error: 'Wire is no longer in the circuit.' };
  const targetNodeIndex = solution.wireNodes[wireIndex]?.nodeIndex;
  if (!Number.isInteger(targetNodeIndex)) return { error: 'Wire is not attached to a circuit node.' };

  const nodeWires = alignedCircuit.wires.filter((_, index) => solution.wireNodes[index]?.nodeIndex === targetNodeIndex);
  const routeForWire = (wire) => {
    if (Array.isArray(wire.points) && wire.points.length > 2) return wire.points.map((point) => ({ x: Number(point.x), y: Number(point.y) }));
    const midX = roundCircuitGrid((wire.x1 + wire.x2) / 2);
    return [{ x: Number(wire.x1), y: Number(wire.y1) }, { x: midX, y: Number(wire.y1) }, { x: midX, y: Number(wire.y2) }, { x: Number(wire.x2), y: Number(wire.y2) }];
  };
  const wireRoutes = nodeWires.map((wire) => ({ wire, route: routeForWire(wire) }));
  const segments = wireRoutes.flatMap(({ wire, route }) => route.slice(1).map((end, index) => ({ wireId: wire.id, a: route[index], b: end })).filter((seg) => Math.hypot(seg.b.x - seg.a.x, seg.b.y - seg.a.y) > 0.01));

  const vertices = [];
  const vertexFor = (x, y) => {
    const existing = vertices.findIndex((vertex) => Math.hypot(vertex.x - x, vertex.y - y) <= 1);
    if (existing >= 0) return existing;
    vertices.push({ x, y, injection: [0, 0] });
    return vertices.length - 1;
  };
  for (const seg of segments) {
    vertexFor(seg.a.x, seg.a.y);
    vertexFor(seg.b.x, seg.b.y);
  }
  const componentResultById = new Map(solution.components.map((item) => [item.id, item]));
  const componentById = new Map(alignedCircuit.components.map((item) => [item.id, item]));
  for (const terminal of solution.terminalNodes) {
    if (terminal.nodeIndex !== targetNodeIndex) continue;
    const part = componentById.get(terminal.componentId);
    const unused = part && DEPENDENT_SOURCE_TYPES.has(part.type) && part.controlMode === 'reference' && terminal.pinIndex >= 2;
    if (unused) continue;
    const vIdx = vertexFor(terminal.x, terminal.y);
    const tc = componentResultById.get(terminal.componentId)?.terminalCurrents?.[terminal.pinIndex] || [0, 0];
    vertices[vIdx].injection = sub(vertices[vIdx].injection, tc);
  }
  for (let i = 0; i < segments.length; i += 1) {
    const { a, b } = segments[i];
    const hA = Math.abs(a.y - b.y) < 0.01;
    for (let j = i + 1; j < segments.length; j += 1) {
      const { a: c, b: d } = segments[j];
      const hB = Math.abs(c.y - d.y) < 0.01;
      if (hA !== hB) {
        const h = hA ? [a, b] : [c, d];
        const v = hA ? [c, d] : [a, b];
        const x = v[0].x;
        const y = h[0].y;
        if (x >= Math.min(h[0].x, h[1].x) - 0.01 && x <= Math.max(h[0].x, h[1].x) + 0.01 && y >= Math.min(v[0].y, v[1].y) - 0.01 && y <= Math.max(v[0].y, v[1].y) + 0.01) {
          vertexFor(x, y);
        }
      }
    }
  }

  const edges = [];
  const seenPerWire = new Set();
  for (const seg of segments) {
    const dx = seg.b.x - seg.a.x;
    const dy = seg.b.y - seg.a.y;
    const lengthSquared = dx * dx + dy * dy;
    if (!lengthSquared) continue;
    const onSeg = [];
    for (let vIdx = 0; vIdx < vertices.length; vIdx += 1) {
      const pt = vertices[vIdx];
      const t = ((pt.x - seg.a.x) * dx + (pt.y - seg.a.y) * dy) / lengthSquared;
      if (t < -0.01 || t > 1.01) continue;
      const dist = Math.hypot(pt.x - (seg.a.x + t * dx), pt.y - (seg.a.y + t * dy));
      if (dist <= 1.2) onSeg.push({ vIdx, t: Math.max(0, Math.min(1, t)) });
    }
    onSeg.sort((p, q) => p.t - q.t);
    for (let k = 1; k < onSeg.length; k += 1) {
      const u = onSeg[k - 1].vIdx;
      const v = onSeg[k].vIdx;
      if (u === v) continue;
      const pairKey = `${seg.wireId}:${Math.min(u, v)}:${Math.max(u, v)}`;
      if (seenPerWire.has(pairKey)) continue;
      seenPerWire.add(pairKey);
      edges.push({ id: edges.length, wireId: seg.wireId, u, v, a: vertices[u], b: vertices[v] });
    }
  }

  const wire = alignedCircuit.wires[wireIndex];
  const probeAt = clickPoint || { x: (wire.x1 + wire.x2) / 2, y: (wire.y1 + wire.y2) / 2 };
  let targetEdge = null;
  let bestDist = Infinity;
  let bestPoint = probeAt;
  for (const edge of edges) {
    if (edge.wireId !== wireId) continue;
    const dx = edge.b.x - edge.a.x;
    const dy = edge.b.y - edge.a.y;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq ? Math.max(0, Math.min(1, ((probeAt.x - edge.a.x) * dx + (probeAt.y - edge.a.y) * dy) / lenSq)) : 0;
    const proj = { x: edge.a.x + t * dx, y: edge.a.y + t * dy };
    const dist = Math.hypot(probeAt.x - proj.x, probeAt.y - proj.y);
    if (dist < bestDist) { bestDist = dist; targetEdge = edge; bestPoint = proj; }
  }
  if (!targetEdge) return { current: 0, real: 0, imaginary: 0, point: probeAt, from: null, to: null };

  const adj = Array.from({ length: vertices.length }, () => []);
  for (const edge of edges) {
    if (edge.id === targetEdge.id) continue;
    adj[edge.u].push(edge.v);
    adj[edge.v].push(edge.u);
  }
  const visited = new Set([targetEdge.u]);
  const bfs = [targetEdge.u];
  for (let cursor = 0; cursor < bfs.length; cursor += 1) {
    for (const next of adj[bfs[cursor]]) {
      if (!visited.has(next)) { visited.add(next); bfs.push(next); }
    }
  }
  if (visited.has(targetEdge.v)) return { error: 'Parallel wire loop — click a component or pin to measure its current.' };

  let sum = [0, 0];
  for (const vIdx of visited) sum = add(sum, vertices[vIdx].injection);
  const currentMag = mag(sum);
  return {
    current: currentMag < 1e-12 ? 0 : currentMag,
    real: Math.abs(sum[0]) < 1e-12 ? 0 : sum[0],
    imaginary: Math.abs(sum[1]) < 1e-12 ? 0 : sum[1],
    point: bestPoint,
    from: sum[0] >= 0 ? targetEdge.a : targetEdge.b,
    to: sum[0] >= 0 ? targetEdge.b : targetEdge.a
  };
}

