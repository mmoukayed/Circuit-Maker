export const TYPES = {
  R: { name: 'Resistor', mark: 'R', unit: 'Ω', value: 1000, group: 'Passives', shortcut: 'R', description: 'Sets resistance between two nodes.' },
  C: { name: 'Capacitor', mark: 'C', unit: 'F', value: 0.000001, group: 'Passives', shortcut: 'C', description: 'Stores charge; open in DC and reactive in AC.' },
  L: { name: 'Inductor', mark: 'L', unit: 'H', value: 0.001, group: 'Passives', shortcut: 'L', description: 'Stores magnetic energy and opposes current changes.' },
  POT: { name: 'Potentiometer', mark: 'P', unit: 'Ω', value: 10000, group: 'Passives', shortcut: 'P', description: 'Adjustable three-terminal resistor.' },
  FUSE: { name: 'Fuse', mark: 'F', unit: 'Ω', value: 0.1, group: 'Passives', description: 'Protective series element.' },
  XFMR: { name: 'Transformer', mark: 'T', unit: 'ratio', value: 1, group: 'Passives', description: 'Coupled primary and secondary windings.' },
  V: { name: 'DC voltage source', mark: 'V', unit: 'V', value: 5, group: 'Sources', shortcut: 'V', description: 'Ideal DC voltage source.' },
  AC: { name: 'AC source', mark: '~', unit: 'V', value: 5, group: 'Sources', description: 'Sinusoidal source magnitude for phasor analysis.' },
  I: { name: 'Current source', mark: 'I', unit: 'A', value: 0.01, group: 'Sources', shortcut: 'I', description: 'Ideal current source.' },
  VCVS: { name: 'Voltage-controlled voltage source', mark: 'E', unit: 'V/V', value: 2, group: 'Dependent Sources', description: 'Output voltage follows the differential control voltage.' },
  VCCS: { name: 'Voltage-controlled current source', mark: 'G', unit: 'S', value: 0.001, group: 'Dependent Sources', description: 'Output current follows the differential control voltage.' },
  CCCS: { name: 'Current-controlled current source', mark: 'F', unit: 'A/A', value: 2, group: 'Dependent Sources', description: 'Output current follows current through its control pins.' },
  CCVS: { name: 'Current-controlled voltage source', mark: 'H', unit: 'Ω', value: 1000, group: 'Dependent Sources', description: 'Output voltage follows current through its control pins.' },
  BATT: { name: 'Battery', mark: 'B', unit: 'V', value: 9, group: 'Sources', description: 'DC battery source.' },
  CLK: { name: 'Clock source', mark: 'CLK', unit: 'V', value: 3.3, group: 'Sources', shortcut: 'K', description: 'Square-wave digital clock source.' },
  CRYSTAL: { name: 'Crystal', mark: 'Y', unit: 'Hz', value: 16000000, group: 'Sources', description: 'Piezoelectric resonator reference.' },
  GND: { name: 'Ground', mark: '⏚', unit: '', value: 0, group: 'Sources', shortcut: 'G', description: 'Reference node for the circuit solver.' },
  D: { name: 'Diode', mark: 'D', unit: 'Vf', value: 0.7, group: 'Semiconductors', shortcut: 'D', description: 'Rectifier diode, anode to cathode.' },
  LED: { name: 'LED', mark: 'LED', unit: 'Vf', value: 2, group: 'Semiconductors', shortcut: 'E', description: 'Light-emitting diode.' },
  ZENER: { name: 'Zener diode', mark: 'Z', unit: 'Vz', value: 5.1, group: 'Semiconductors', description: 'Reverse-voltage reference diode.' },
  NPN: { name: 'NPN transistor', mark: 'NPN', unit: 'β', value: 100, group: 'Semiconductors', shortcut: 'Q', description: 'Bipolar junction transistor.' },
  PNP: { name: 'PNP transistor', mark: 'PNP', unit: 'β', value: 100, group: 'Semiconductors', description: 'Complementary bipolar transistor.' },
  NMOS: { name: 'NMOS transistor', mark: 'N', unit: 'Vth', value: 2, group: 'Semiconductors', description: 'N-channel MOSFET.' },
  PMOS: { name: 'PMOS transistor', mark: 'P', unit: 'Vth', value: 2, group: 'Semiconductors', description: 'P-channel MOSFET.' },
  SW: { name: 'Toggle switch', mark: 'SW', unit: 'state', value: 0, group: 'Switches', shortcut: 'J', description: 'Ideal open/closed switch.' },
  BTN: { name: 'Push button', mark: 'BTN', unit: 'state', value: 0, group: 'Switches', shortcut: 'B', description: 'Momentary normally-open button.' },
  RELAY: { name: 'Relay', mark: 'RY', unit: 'V', value: 5, group: 'Switches', description: 'Electromagnetic coil and isolated contact.' },
  OPAMP: { name: 'Operational amplifier', mark: 'OP', unit: 'Aol', value: 100000, group: 'ICs', shortcut: 'O', description: 'Five-pin high-gain amplifier.' },
  TIMER555: { name: '555 timer IC', mark: '555', unit: '', value: 0, group: 'ICs', description: 'Eight-pin timing and oscillator IC.' },
  AND: { name: 'AND gate', mark: '&', unit: '', value: 0, group: 'ICs', description: 'Two-input digital AND gate.' },
  OR: { name: 'OR gate', mark: '≥1', unit: '', value: 0, group: 'ICs', description: 'Two-input digital OR gate.' },
  NOT: { name: 'Inverter', mark: '1', unit: '', value: 0, group: 'ICs', description: 'Single-input digital inverter.' },
  XOR: { name: 'XOR gate', mark: '⊕', unit: '', value: 0, group: 'ICs', description: 'Two-input exclusive OR gate.' },
  NTC: { name: 'Thermistor', mark: 'NTC', unit: 'Ω', value: 10000, group: 'Sensors', description: 'Temperature-dependent resistor.' },
  LDR: { name: 'Photoresistor', mark: 'LDR', unit: 'Ω', value: 10000, group: 'Sensors', description: 'Light-dependent resistor.' },
  THERM: { name: 'Temperature sensor', mark: '°C', unit: 'V', value: 0.25, group: 'Sensors', description: 'Three-pin analog temperature sensor.' },
  HALL: { name: 'Hall sensor', mark: 'H', unit: 'V', value: 0, group: 'Sensors', description: 'Magnetic field sensor output.' },
  ULTRASONIC: { name: 'Ultrasonic sensor', mark: 'US', unit: '', value: 0, group: 'Sensors', description: 'Trigger/echo distance sensor.' },
  LAMP: { name: 'Lamp', mark: 'L', unit: 'Ω', value: 100, group: 'Actuators', description: 'Resistive lamp load.' },
  MOTOR: { name: 'DC motor', mark: 'M', unit: 'Ω', value: 10, group: 'Actuators', shortcut: 'M', description: 'Motor load with back-EMF terminals.' },
  BUZZER: { name: 'Buzzer', mark: 'BZ', unit: 'Ω', value: 32, group: 'Actuators', description: 'Audible indicator load.' }
};

export const COMPONENT_GROUPS = ['Passives', 'Sources', 'Dependent Sources', 'Semiconductors', 'Switches', 'ICs', 'Sensors', 'Actuators'];
export const componentDesignator = (type) => ({ VCVS: 'E', VCCS: 'G', CCCS: 'F', CCVS: 'H' }[type] || type);
export const DEPENDENT_SOURCE_TYPES = ['VCVS', 'VCCS', 'CCCS', 'CCVS'];
export const CURRENT_CONTROLLED_TYPES = ['CCCS', 'CCVS'];
export const SOLVER_SUPPORTED_TYPES = ['GND', 'V', 'AC', 'BATT', 'CLK', 'I', 'VCVS', 'VCCS', 'CCCS', 'CCVS', 'R', 'FUSE', 'NTC', 'LDR', 'LAMP', 'MOTOR', 'BUZZER', 'C', 'L', 'SW', 'BTN', 'POT'];
export const GRID_STEP = 20;
export const GRID_VERSION = 3;

export const PIN_LAYOUTS = {
  GND: [[0, 0]], POT: [[-40, 0], [40, 0], [0, -40]],
  VCVS: [[40, 0], [-40, 0], [0, -40], [0, 40]], VCCS: [[40, 0], [-40, 0], [0, -40], [0, 40]], CCCS: [[40, 0], [-40, 0], [0, -40], [0, 40]], CCVS: [[40, 0], [-40, 0], [0, -40], [0, 40]],
  OPAMP: [[-40, -20], [-40, 20], [40, 0], [0, -40], [0, 40]],
  TIMER555: [[-40, -40], [-40, -20], [-40, 20], [-40, 40], [40, -40], [40, -20], [40, 20], [40, 40]],
  AND: [[-40, -20], [-40, 20], [40, 0]], OR: [[-40, -20], [-40, 20], [40, 0]], XOR: [[-40, -20], [-40, 20], [40, 0]], NOT: [[-40, 0], [40, 0]],
  NPN: [[-40, 0], [40, -20], [40, 20]], PNP: [[-40, 0], [40, -20], [40, 20]], NMOS: [[-40, 0], [40, -20], [40, 20]], PMOS: [[-40, 0], [40, -20], [40, 20]],
  RELAY: [[-40, -20], [-40, 20], [40, -20], [40, 20]], XFMR: [[-40, -20], [-40, 20], [40, -20], [40, 20]],
  THERM: [[-40, -20], [-40, 20], [40, 0]], HALL: [[-40, -20], [-40, 20], [40, 0]], ULTRASONIC: [[-40, -20], [-40, 20], [40, -20], [40, 20]]
};

export const componentPinOffsets = (type) => ['V', 'AC', 'BATT', 'CLK'].includes(type) ? [[40, 0], [-40, 0]] : PIN_LAYOUTS[type] || [[-40, 0], [40, 0]];
export const roundGrid = (n) => Math.round(n / GRID_STEP) * GRID_STEP;

export const componentPins = (component) => {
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
};

export function uniqueReferenceLabel(requested, type, components, excludeId = null) {
  const fallbackCount = components.filter((part) => part.type === type && part.id !== excludeId).length + 1;
  const base = String(requested || '').trim() || `${componentDesignator(type)}${fallbackCount}`;
  const used = new Set(components.filter((part) => part.id !== excludeId).map((part) => String(part.label || '').trim().toLowerCase()).filter(Boolean));
  let candidate = base;
  for (let suffix = 2; used.has(candidate.toLowerCase()); suffix += 1) candidate = `${base}_${suffix}`;
  return candidate;
}

export function ensureUniqueReferenceLabels(components = []) {
  const used = new Set();
  let changed = false;
  const normalized = components.map((part, index) => {
    const base = String(part.label || '').trim() || `${componentDesignator(part.type)}${index + 1}`;
    let label = base;
    for (let suffix = 2; used.has(label.toLowerCase()); suffix += 1) label = `${base}_${suffix}`;
    used.add(label.toLowerCase());
    if (label === part.label) return part;
    changed = true;
    return { ...part, label };
  });
  return changed ? normalized : components;
}

export const wireRoute = (wire) => {
  if (Array.isArray(wire.points) && wire.points.length >= 2) return wire.points;
  const midX = roundGrid((wire.x1 + wire.x2) / 2);
  return [{ x: wire.x1, y: wire.y1 }, { x: midX, y: wire.y1 }, { x: midX, y: wire.y2 }, { x: wire.x2, y: wire.y2 }];
};

export const cleanWireRoute = (points) => {
  const distinct = points.filter((point, index) => index === 0 || Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 0.01);
  return distinct.filter((point, index) => {
    if (index === 0 || index === distinct.length - 1) return true;
    const before = distinct[index - 1]; const after = distinct[index + 1];
    const cross = (point.x - before.x) * (after.y - point.y) - (point.y - before.y) * (after.x - point.x);
    const dot = (point.x - before.x) * (after.x - point.x) + (point.y - before.y) * (after.y - point.y);
    return Math.abs(cross) > 0.01 || dot < -0.01;
  });
};

export function moveComponentAndConnections(circuit, componentId, changes) {
  const previous = circuit.components.find((component) => component.id === componentId);
  if (!previous) return circuit;
  const moved = { ...previous, ...changes };
  const oldPins = componentPins(previous);
  const newPins = componentPins(moved);
  const moveEndpoint = (wire, keyX, keyY) => {
    const endpoint = { x: wire[keyX], y: wire[keyY] };
    const pinIndex = oldPins.findIndex((pin) => Math.hypot(endpoint.x - pin.x, endpoint.y - pin.y) <= 1);
    if (pinIndex < 0) return wire;
    const pin = newPins[pinIndex];
    const updated = { ...wire, [keyX]: pin.x, [keyY]: pin.y };
    const points = cleanWireRoute(wireRoute(wire).map((point) => ({ ...point })));
    const isStart = keyX === 'x1';
    const endIndex = isStart ? 0 : points.length - 1;
    const neighborIndex = isStart ? 1 : points.length - 2;
    const oldEnd = points[endIndex]; const neighbor = points[neighborIndex];
    const horizontal = Math.abs(oldEnd.y - neighbor.y) < 0.01;
    const vertical = Math.abs(oldEnd.x - neighbor.x) < 0.01;
    points[endIndex] = { x: pin.x, y: pin.y };
    if (horizontal && Math.abs(pin.y - neighbor.y) >= 0.01) {
      const bend = { x: neighbor.x, y: pin.y };
      points.splice(isStart ? 1 : points.length - 1, 0, bend);
    } else if (vertical && Math.abs(pin.x - neighbor.x) >= 0.01) {
      const bend = { x: pin.x, y: neighbor.y };
      points.splice(isStart ? 1 : points.length - 1, 0, bend);
    }
    updated.points = cleanWireRoute(points);
    return updated;
  };
  return {
    ...circuit,
    components: circuit.components.map((component) => component.id === componentId ? moved : component),
    wires: circuit.wires.map((wire) => moveEndpoint(moveEndpoint(wire, 'x1', 'y1'), 'x2', 'y2'))
  };
}

export const smartOrthogonalWirePoints = (start, end, components = [], wires = []) => {
  const candidates = [
    ...(Math.abs(start.x - end.x) < 0.01 || Math.abs(start.y - end.y) < 0.01 ? [[start, end]] : []),
    [start, { x: end.x, y: start.y }, end],
    [start, { x: start.x, y: end.y }, end],
    [start, { x: roundGrid((start.x + end.x) / 2), y: start.y }, { x: roundGrid((start.x + end.x) / 2), y: end.y }, end],
    [start, { x: start.x, y: roundGrid((start.y + end.y) / 2) }, { x: end.x, y: roundGrid((start.y + end.y) / 2) }, end]
  ];
  components.forEach((component) => {
    const halfWidth = component.type === 'TIMER555' ? 32 : component.type === 'OPAMP' ? 28 : 25;
    const halfHeight = component.type === 'TIMER555' ? 48 : component.type === 'OPAMP' ? 30 : 25;
    const left = component.x - halfWidth - 12; const right = component.x + halfWidth + 12;
    const top = component.y - halfHeight - 12; const bottom = component.y + halfHeight + 12;
    for (const y of [top, bottom]) candidates.push([start, { x: start.x, y }, { x: end.x, y }, end]);
    for (const x of [left, right]) candidates.push([start, { x, y: start.y }, { x, y: end.y }, end]);
  });
  const routeCost = (raw) => {
    const route = cleanWireRoute(raw);
    let length = 0; let collisions = 0; let overlaps = 0;
    for (let i = 1; i < route.length; i += 1) {
      const a = route[i - 1]; const b = route[i];
      length += Math.hypot(b.x - a.x, b.y - a.y);
      const horizontal = Math.abs(a.y - b.y) < 0.01;
      for (const component of components) {
        if (Math.hypot(a.x - component.x, a.y - component.y) < 24 || Math.hypot(b.x - component.x, b.y - component.y) < 24) continue;
        const hw = component.type === 'TIMER555' ? 32 : component.type === 'OPAMP' ? 28 : 25;
        const hh = component.type === 'TIMER555' ? 48 : component.type === 'OPAMP' ? 30 : 25;
        const intersects = horizontal
          ? a.y >= component.y - hh - 7 && a.y <= component.y + hh + 7 && Math.max(Math.min(a.x, b.x), component.x - hw - 7) < Math.min(Math.max(a.x, b.x), component.x + hw + 7)
          : a.x >= component.x - hw - 7 && a.x <= component.x + hw + 7 && Math.max(Math.min(a.y, b.y), component.y - hh - 7) < Math.min(Math.max(a.y, b.y), component.y + hh + 7);
        if (intersects) collisions += 1;
      }
      for (const wire of wires) {
        const other = wireRoute(wire);
        for (let j = 1; j < other.length; j += 1) {
          const c = other[j - 1]; const d = other[j];
          const otherHorizontal = Math.abs(c.y - d.y) < 0.01;
          const overlapsSegment = horizontal === otherHorizontal && (horizontal
            ? Math.abs(a.y - c.y) < 4 && Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) < Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x))
            : Math.abs(a.x - c.x) < 4 && Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) < Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)));
          if (overlapsSegment) overlaps += 1;
        }
      }
    }
    return length + Math.max(0, route.length - 2) * 7 + collisions * 1800 + overlaps * 24;
  };
  return candidates.reduce((best, route) => routeCost(route) < routeCost(best) ? route : best, candidates[0]).map((point) => ({ x: point.x, y: point.y }));
};
