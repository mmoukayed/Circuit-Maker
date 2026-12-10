import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { normalizeCircuitGrid, simulateCircuit, measureResistance, measureWireCurrent } from '../shared/solver.js';
import { initFirebase, logCmEvent, analyticsOptedIn, setAnalyticsOptIn, firebaseStatus } from './firebase.js';
import './styles.css';

const TYPES = {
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
const COMPONENT_GROUPS = ['Passives', 'Sources', 'Dependent Sources', 'Semiconductors', 'Switches', 'ICs', 'Sensors', 'Actuators'];
const componentDesignator = (type) => ({ VCVS: 'E', VCCS: 'G', CCCS: 'F', CCVS: 'H' }[type] || type);
const DEPENDENT_SOURCE_TYPES = ['VCVS', 'VCCS', 'CCCS', 'CCVS'];
const CURRENT_CONTROLLED_TYPES = ['CCCS', 'CCVS'];
const SOLVER_SUPPORTED_TYPES = ['GND', 'V', 'AC', 'BATT', 'CLK', 'I', 'VCVS', 'VCCS', 'CCCS', 'CCVS', 'R', 'FUSE', 'NTC', 'LDR', 'LAMP', 'MOTOR', 'BUZZER', 'C', 'L', 'SW', 'BTN', 'POT'];
const GRID_STEP = 20;
const GRID_VERSION = 3;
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
function uniqueReferenceLabel(requested, type, components, excludeId = null) {
  const fallbackCount = components.filter((part) => part.type === type && part.id !== excludeId).length + 1;
  const base = String(requested || '').trim() || `${componentDesignator(type)}${fallbackCount}`;
  const used = new Set(components.filter((part) => part.id !== excludeId).map((part) => String(part.label || '').trim().toLowerCase()).filter(Boolean));
  let candidate = base;
  for (let suffix = 2; used.has(candidate.toLowerCase()); suffix += 1) candidate = `${base}_${suffix}`;
  return candidate;
}
function ensureUniqueReferenceLabels(components = []) {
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
const DEFAULT_CIRCUIT = {
  gridVersion: GRID_VERSION,
  components: [
    { id: 'v1', type: 'V', label: 'V1', value: 5, x: 380, y: 360, rotation: 270 },
    { id: 'r1', type: 'R', label: 'R1', value: 1000, x: 620, y: 360, rotation: 90 },
    { id: 'g1', type: 'GND', label: 'GND', value: 0, x: 380, y: 400, rotation: 0 }
  ],
  wires: [
    { id: 'w1', x1: 380, y1: 320, x2: 620, y2: 320 },
    { id: 'w2', x1: 620, y1: 400, x2: 380, y2: 400 }
  ]
};
const EMPTY_CIRCUIT = { gridVersion: GRID_VERSION, components: [], wires: [] };
const EXAMPLES = [
  { id: 'resistor-load', name: 'DC resistor load', analysis: 'dc', circuit: DEFAULT_CIRCUIT },
  { id: 'voltage-divider', name: 'Voltage divider', analysis: 'dc', circuit: {
    gridVersion: GRID_VERSION,
    components: [
      { id: 'ev1', type: 'V', label: 'V1', value: 5, x: 240, y: 360, rotation: 270 },
      { id: 'er1', type: 'R', label: 'R1', value: 1000, x: 440, y: 320, rotation: 0 },
      { id: 'er2', type: 'R', label: 'R2', value: 2000, x: 600, y: 320, rotation: 0 },
      { id: 'eg1', type: 'GND', label: 'GND', value: 0, x: 240, y: 400, rotation: 0 },
      { id: 'eg2', type: 'GND', label: 'GND2', value: 0, x: 640, y: 400, rotation: 0 }
    ],
    wires: [
      { id: 'ew1', x1: 240, y1: 320, x2: 400, y2: 320 }, { id: 'ew2', x1: 480, y1: 320, x2: 560, y2: 320 },
      { id: 'ew3', x1: 640, y1: 320, x2: 640, y2: 400 }, { id: 'ew4', x1: 240, y1: 400, x2: 640, y2: 400 }
    ]
  } },
  { id: 'rc-lowpass', name: 'RC low-pass filter', analysis: 'ac', circuit: {
    gridVersion: GRID_VERSION,
    components: [
      { id: 'cv1', type: 'AC', label: 'V1', value: 5, x: 240, y: 360, rotation: 270 },
      { id: 'cr1', type: 'R', label: 'R1', value: 1000, x: 420, y: 320, rotation: 0 },
      { id: 'cc1', type: 'C', label: 'C1', value: 0.000001, x: 560, y: 320, rotation: 0 },
      { id: 'cg1', type: 'GND', label: 'GND', value: 0, x: 240, y: 400, rotation: 0 },
      { id: 'cg2', type: 'GND', label: 'GND2', value: 0, x: 600, y: 400, rotation: 0 }
    ],
    wires: [
      { id: 'cw1', x1: 240, y1: 320, x2: 380, y2: 320 }, { id: 'cw2', x1: 460, y1: 320, x2: 520, y2: 320 },
      { id: 'cw3', x1: 600, y1: 320, x2: 600, y2: 400 }, { id: 'cw4', x1: 240, y1: 400, x2: 600, y2: 400 }
    ]
  } },
  { id: 'clock-divider', name: 'Clock and divider', analysis: 'dc', circuit: {
    gridVersion: GRID_VERSION,
    components: [
      { id: 'kv1', type: 'CLK', label: 'CLK1', value: 3.3, x: 340, y: 360, rotation: 270 },
      { id: 'kr1', type: 'R', label: 'R1', value: 4700, x: 540, y: 320, rotation: 0 },
      { id: 'kg1', type: 'GND', label: 'GND', value: 0, x: 340, y: 400, rotation: 0 },
      { id: 'kg2', type: 'GND', label: 'GND2', value: 0, x: 580, y: 400, rotation: 0 }
    ],
    wires: [{ id: 'kw1', x1: 340, y1: 320, x2: 500, y2: 320 }, { id: 'kw2', x1: 580, y1: 320, x2: 580, y2: 400 }, { id: 'kw3', x1: 340, y1: 400, x2: 580, y2: 400 }]
  } }
];
const makeId = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
const roundGrid = (n) => Math.round(n / GRID_STEP) * GRID_STEP;
const componentPins = (component) => {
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
const wireRoute = (wire) => {
  if (Array.isArray(wire.points) && wire.points.length >= 2) return wire.points;
  const midX = roundGrid((wire.x1 + wire.x2) / 2);
  return [{ x: wire.x1, y: wire.y1 }, { x: midX, y: wire.y1 }, { x: midX, y: wire.y2 }, { x: wire.x2, y: wire.y2 }];
};
const wirePath = (wire) => wireRoute(wire).map((point, index) => `${index ? 'L' : 'M'}${point.x} ${point.y}`).join(' ');
const orthogonalWirePoints = (start, end) => start.x === end.x || start.y === end.y
  ? [{ x: start.x, y: start.y }, { x: end.x, y: end.y }]
  : [{ x: start.x, y: start.y }, { x: end.x, y: start.y }, { x: end.x, y: end.y }];
function moveComponentAndConnections(circuit, componentId, changes) {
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
const nearestWirePoint = (wire, point) => {
  const route = wireRoute(wire);
  let nearest = null;
  for (let i = 1; i < route.length; i += 1) {
    const a = route[i - 1]; const b = route[i];
    const dx = b.x - a.x; const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared)) : 0;
    const candidate = { x: a.x + t * dx, y: a.y + t * dy };
    const distance = Math.hypot(point.x - candidate.x, point.y - candidate.y);
    if (!nearest || distance < nearest.distance) nearest = { ...candidate, distance, segmentIndex: i - 1 };
  }
  return nearest;
};
const cleanWireRoute = (points) => {
  const distinct = points.filter((point, index) => index === 0 || Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y) > 0.01);
  return distinct.filter((point, index) => {
    if (index === 0 || index === distinct.length - 1) return true;
    const before = distinct[index - 1]; const after = distinct[index + 1];
    const cross = (point.x - before.x) * (after.y - point.y) - (point.y - before.y) * (after.x - point.x);
    const dot = (point.x - before.x) * (after.x - point.x) + (point.y - before.y) * (after.y - point.y);
    return Math.abs(cross) > 0.01 || dot < -0.01;
  });
};
const wireFromRoute = (points, id = makeId('wire')) => {
  const route = cleanWireRoute(points);
  const first = route[0]; const last = route[route.length - 1];
  return { id, x1: first.x, y1: first.y, x2: last.x, y2: last.y, points: route };
};
const shiftWireSegment = (route, segmentIndex, horizontal, target) => {
  const points = route.map((point) => ({ ...point }));
  const lastSegment = points.length - 2;
  if (horizontal && segmentIndex === 0) {
    const start = points[0]; const end = points[1];
    if (points.length === 2) return cleanWireRoute([start, { x: start.x, y: target }, { x: end.x, y: target }, end]);
    return cleanWireRoute([start, { x: start.x, y: target }, { x: end.x, y: target }, ...points.slice(2)]);
  }
  if (!horizontal && segmentIndex === 0) {
    const start = points[0]; const end = points[1];
    if (points.length === 2) return cleanWireRoute([start, { x: target, y: start.y }, { x: target, y: end.y }, end]);
    return cleanWireRoute([start, { x: target, y: start.y }, { x: target, y: end.y }, ...points.slice(2)]);
  }
  if (segmentIndex === lastSegment) {
    const start = points[segmentIndex]; const end = points[segmentIndex + 1];
    const bend = horizontal ? { x: end.x, y: target } : { x: target, y: end.y };
    const movedStart = horizontal ? { x: start.x, y: target } : { x: target, y: start.y };
    return cleanWireRoute([...points.slice(0, segmentIndex), movedStart, bend, end]);
  }
  if (horizontal) { points[segmentIndex].y = target; points[segmentIndex + 1].y = target; }
  else { points[segmentIndex].x = target; points[segmentIndex + 1].x = target; }
  return cleanWireRoute(points);
};
const preserveWireBranches = (route, horizontal, target, anchors) => {
  let points = route.map((point) => ({ ...point }));
  for (const anchor of anchors) {
    const projected = horizontal ? { x: anchor.x, y: target } : { x: target, y: anchor.y };
    let insertion = null;
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1]; const b = points[index];
      const aligned = horizontal ? Math.abs(a.y - target) < 0.01 && Math.abs(b.y - target) < 0.01 : Math.abs(a.x - target) < 0.01 && Math.abs(b.x - target) < 0.01;
      const within = horizontal ? projected.x >= Math.min(a.x, b.x) - 0.01 && projected.x <= Math.max(a.x, b.x) + 0.01 : projected.y >= Math.min(a.y, b.y) - 0.01 && projected.y <= Math.max(a.y, b.y) + 0.01;
      if (aligned && within) { insertion = { index, a, b }; break; }
    }
    if (!insertion) continue;
    const { index, a, b } = insertion;
    if (Math.hypot(projected.x - a.x, projected.y - a.y) < 0.01) points.splice(index, 0, anchor, projected);
    else if (Math.hypot(projected.x - b.x, projected.y - b.y) < 0.01) points.splice(index + 1, 0, anchor, projected);
    else points.splice(index, 0, projected, anchor, projected);
  }
  return cleanWireRoute(points);
};
const wireBranchAnchors = (circuit, wire, segmentIndex) => {
  const route = cleanWireRoute(wireRoute(wire));
  const a = route[segmentIndex]; const b = route[segmentIndex + 1];
  if (!a || !b) return [];
  const horizontal = Math.abs(a.y - b.y) <= Math.abs(a.x - b.x);
  const otherRoutes = circuit.wires.filter((item) => item.id !== wire.id).map(wireRoute);
  const candidates = [
    ...circuit.components.flatMap(componentPins),
    ...otherRoutes.flat(),
    ...otherRoutes.flatMap((otherRoute) => otherRoute.slice(1).flatMap((point, index) => {
      const start = otherRoute[index];
      const otherHorizontal = Math.abs(point.y - start.y) <= Math.abs(point.x - start.x);
      if (horizontal === otherHorizontal) return [];
      const cross = horizontal ? { x: start.x, y: a.y } : { x: a.x, y: start.y };
      const liesOnSelected = horizontal
        ? cross.x >= Math.min(a.x, b.x) - 1 && cross.x <= Math.max(a.x, b.x) + 1
        : cross.y >= Math.min(a.y, b.y) - 1 && cross.y <= Math.max(a.y, b.y) + 1;
      const liesOnOther = otherHorizontal
        ? cross.x >= Math.min(start.x, point.x) - 1 && cross.x <= Math.max(start.x, point.x) + 1
        : cross.y >= Math.min(start.y, point.y) - 1 && cross.y <= Math.max(start.y, point.y) + 1;
      return liesOnSelected && liesOnOther ? [cross] : [];
    }))
  ];
  return candidates.filter((point) => {
    const onSegment = horizontal
      ? Math.abs(point.y - a.y) < 1 && point.x >= Math.min(a.x, b.x) - 1 && point.x <= Math.max(a.x, b.x) + 1
      : Math.abs(point.x - a.x) < 1 && point.y >= Math.min(a.y, b.y) - 1 && point.y <= Math.max(a.y, b.y) + 1;
    return onSegment && Math.hypot(point.x - a.x, point.y - a.y) > 1 && Math.hypot(point.x - b.x, point.y - b.y) > 1;
  }).filter((point, index, all) => all.findIndex((other) => Math.hypot(point.x - other.x, point.y - other.y) < 1) === index).map((point) => ({ x: point.x, y: point.y }));
};
const smartOrthogonalWirePoints = (start, end, components, wires) => {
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
const wireJunctions = (wires) => {
  const candidates = wires.flatMap((wire) => [{ x: wire.x1, y: wire.y1, source: wire.id }, { x: wire.x2, y: wire.y2, source: wire.id }]);
  const junctions = [];
  for (const point of candidates) {
    const connected = wires.some((wire) => wire.id !== point.source && nearestWirePoint(wire, point).distance < 1);
    if (connected && !junctions.some((item) => Math.hypot(item.x - point.x, item.y - point.y) < 1)) junctions.push(point);
  }
  return junctions;
};
function beginComponentDrag(event, type) {
  event.dataTransfer.setData('text/component', type);
  event.dataTransfer.effectAllowed = 'copy';
  const preview = event.currentTarget.querySelector('.component-icon svg');
  const ghost = document.createElement('div');
  ghost.className = 'drag-symbol-ghost';
  ghost.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="76" height="76" viewBox="0 0 92 92">${preview?.innerHTML || ''}</svg>`;
  document.body.appendChild(ghost);
  event.dataTransfer.setDragImage(ghost, 38, 38);
  window.setTimeout(() => ghost.remove(), 0);
}

function Icon({ name, size = 18 }) {
  const paths = {
    cursor: <><path d="m5 3 14 9-7 1-3 7z" /><path d="m12 13 4 6" /></>,
    hand: <><path d="M8 11V5a2 2 0 0 1 4 0v5-2a2 2 0 0 1 4 0v3-1a2 2 0 0 1 4 0v6a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-3l-3-4a2 2 0 0 1 3-2l1 1" /></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" /></>,
    edit: <><path d="M12 20h9" /><path d="m16.5 3.5 4 4L8 20l-5 1 1-5z" /></>,
    scissors: <><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="m8.2 8.2 12 12M14 10l6-6M8.2 15.8 12 12" /></>,
    wire: <><path d="M3 15h4l3-7h4l3 7h4" /><circle cx="3" cy="15" r="1.5" /><circle cx="21" cy="15" r="1.5" /></>,
    save: <><path d="M5 3h12l4 4v14H3V3z" /><path d="M7 3v6h10V3M7 21v-7h10v7" /></>,
    link: <><path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 21l1.7-1.7" /></>,
    folder: <><path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M3 9h18" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-1.8 1.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5v.2h-2.6v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1-1.8-1.8.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H6.3v-2.6h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 1.8-1.8.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.5v-.2H15v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1 1.8 1.8-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1h.2V14h-.2a1.7 1.7 0 0 0-1.5 1z" /></>,
    play: <><path d="m8 5 11 7-11 7z" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
    trash: <><path d="M4 7h16M10 11v6M14 11v6M5 7l1 14h12l1-14M9 7V4h6v3" /></>,
    chevron: <><path d="m7 10 5 5 5-5" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    grid: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></>,
    bolt: <><path d="m13 2-9 12h7l-1 8 10-13h-7z" /></>,
    user: <><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>,
    check: <><path d="m5 12 4 4L19 6" /></>,
    rotate: <><path d="M20 7v5h-5" /><path d="M19 12a7.5 7.5 0 1 1-2.2-5.3L20 10" /></>,
    flipH: <><path d="M12 3v18M4 7l-3 5 3 5M20 7l3 5-3 5M7 4l5 3 5-3M7 20l5-3 5 3" /></>,
    flipV: <><path d="M3 12h18M7 4l5-3 5 3M7 20l5 3 5-3M4 7l3 5-3 5M20 7l-3 5 3 5" /></>,
    undo: <><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-2" /></>,
    redo: <><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h2" /></>,
    inspect: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="2" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3" /></>,
    meter: <><path d="M4 18a8 8 0 0 1 16 0" /><path d="m12 13 4-4M5 18h14" /><circle cx="12" cy="18" r="1.5" /></>
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || <circle cx="12" cy="12" r="8" />}</svg>;
}

function ComponentSymbol({ component, selected, showLabels, onSelect, onDragStart, result, interactive = true, activeTool = 'select', showMeterProbes = false, meterMode = 'voltage', meterProbes = [], currentProbe = null }) {
  const { type, x, y, rotation = 0, label } = component;
  const isGround = type === 'GND';
  const flipX = component.flipX ? -1 : 1;
  const flipY = component.flipY ? -1 : 1;
  const annotationTransform = `rotate(${-rotation}) scale(${flipX} ${flipY})`;
  const pins = componentPinOffsets(type).map(([px, py]) => ({ x: px, y: py }));
  let symbol = null;
  if (type === 'R' || type === 'FUSE' || type === 'NTC' || type === 'LDR') symbol = <><path className={type === 'FUSE' ? 'symbol-fill' : 'symbol'} d={type === 'FUSE' ? 'M-18-8H18V8H-18Z' : 'M-22 0h4l4-9 7 18 7-18 7 18 7-18 4 9h4'} />{type === 'NTC' && <path className="symbol" d="m-12 12 24-24m-5 0h5v5" />}{type === 'LDR' && <path className="symbol" d="m-16-20 8 6m-3-9 3 9-9-2m14 0 8 6m-3-9 3 9-9-2" />}</>;
  if (type === 'C') symbol = <path className="symbol" d="M-5-14v28M5-14v28" />;
  if (type === 'L') symbol = <path className="symbol" d="M-22 0h3c0-15 13-15 13 0 0-15 13-15 13 0 0-15 13-15 13 0h2" />;
  if (type === 'V' || type === 'AC' || type === 'BATT' || type === 'CLK' || type === 'I') {
    // For current sources, draw the arrow pointing from pin 1 (−, left) toward pin 0 (+, right)
    // so it tracks the signed current direction. When simulation results are available the arrow
    // rotates to match the actual current direction (positive = out of pin 0).
    const iCurrentReal = result?.currentReal ?? (Number(component.value) || 0);
    // Arrow path points up in local space; rotate(90) points it right (+x, pin 0 side),
    // rotate(-90) points it left. Positive source current flows pin 0 → pin 1 (left → right
    // at rotation 0), matching the MNA stamp, so it follows the actual current direction.
    const arrowRotate = iCurrentReal >= 0 ? 90 : -90;
    symbol = <><circle className="symbol-fill" cx="0" cy="0" r="21" />{type === 'V' || type === 'BATT' ? <><text className="symbol-text power-mark" x="8" y="4" textAnchor="middle">+</text><text className="symbol-text power-mark" x="-8" y="4" textAnchor="middle">−</text></> : type === 'I' ? <g transform={`rotate(${arrowRotate})`}><path className="symbol" d="M0 10V-9m0 0-5 5m5-5 5 5" /></g> : type === 'AC' ? <path className="symbol" d="M-12 0c4-13 8 13 12 0s8 13 12 0" /> : <path className="symbol" d="M-11 6V-6h5v12h6V-6h5v12h6" />}</>;
  }
  if (['VCVS', 'VCCS', 'CCCS', 'CCVS'].includes(type)) symbol = <><path className="symbol-fill" d="M0-22 22 0 0 22-22 0Z" />{['VCVS', 'CCVS'].includes(type) ? <><text className="dependent-polarity" x="12" y="4" textAnchor="middle">+</text><text className="dependent-polarity" x="-12" y="4" textAnchor="middle">−</text></> : <path className="symbol" d="M11 8H-10m0 0 5-5m-5 5 5 5" />}<text className="dependent-polarity" x="0" y="-12" textAnchor="middle">+</text><text className="dependent-polarity" x="0" y="20" textAnchor="middle">−</text></>;
  if (type === 'GND') symbol = <><circle className="symbol-fill ground-ring" cx="0" cy="0" r="4" /><path className="symbol" d="M0 4v7M-13 11h26M-9 16h18M-5 21h10" /></>;
  if (type === 'D' || type === 'LED' || type === 'ZENER') symbol = <><path className="symbol-fill" d="M-12-12 9 0-12 12Z" /><path className="symbol" d={type === 'ZENER' ? 'M10-13v7l-4 3m4 1v7l4 3' : 'M10-13v26'} />{type === 'LED' && <path className="symbol" d="m-4-18 8-7m-4 0 4 0v4m3 9 8-7m-4 0 4 0v4" />}</>;
  if (type === 'NPN' || type === 'PNP') symbol = <><circle className="symbol-fill" cx="0" cy="0" r="20" /><path className="symbol" d="M-8-13v26M-8-8 12-20M-8 8 12 20" />{type === 'NPN' ? <path className="symbol" d="m7 15 5 5 1-7" /> : <path className="symbol" d="m-3 5-5 3 7 2" />}</>;
  if (type === 'NMOS' || type === 'PMOS') symbol = <><path className="symbol" d="M-8-15v30M3-16v32M-18 0h10M3-11h12v-15M3 11h12v15" />{type === 'NMOS' ? <path className="symbol" d="m8-4 5 4-5 4" /> : <path className="symbol" d="m15-4-5 4 5 4" />}</>;
  if (type === 'POT') symbol = <><path className="symbol" d="M-22 0h4l4-9 7 18 7-18 7 18 7-18 4 9h4M0-30v13m-5-5 5 5 5-5" /></>;
  if (type === 'SW' || type === 'BTN') symbol = <><circle className="symbol-fill" cx="-13" cy="0" r="2.5" /><circle className="symbol-fill" cx="13" cy="0" r="2.5" /><path className="symbol" d={Number(component.value) > 0 ? 'M-13 0H13' : type === 'BTN' ? 'M-13 0V-9h20' : 'M-13 0 8-11'} />{type === 'BTN' && <path className="symbol" d="M0-17h12m-6-4v4" />}</>;
  if (type === 'RELAY') symbol = <><path className="symbol" d="M-20-10c-10 4 10 8 0 12s10 8 0 12M-20-10h-8m8 24h-8M8-10h20M8 12h20M4-10 19-1" /><circle className="symbol-fill" cx="4" cy="-10" r="2" /><circle className="symbol-fill" cx="19" cy="-1" r="2" /></>;
  if (type === 'XFMR') symbol = <><path className="symbol" d="M-14-17c-16 5 16 10 0 15s16 10 0 15M14-17c-16 5 16 10 0 15s16 10 0 15M0-22v44" /></>;
  if (type === 'OPAMP') symbol = <><path className="symbol-fill" d="M-20-23 22 0-20 23Z" /><path className="symbol" d="M-16-10h8m-4-4v8m-4 15h8M8 0h8" /><text className="symbol-text" x="1" y="-8" textAnchor="middle">OP</text></>;
  if (type === 'TIMER555') symbol = <><rect className="symbol-fill" x="-24" y="-40" width="48" height="80" rx="3" /><text className="symbol-text" x="0" y="4" textAnchor="middle">555</text></>;
  if (['AND', 'OR', 'XOR', 'NOT'].includes(type)) symbol = type === 'AND' ? <path className="symbol-fill" d="M-19-19H-2a19 19 0 0 1 0 38h-17Z" /> : type === 'NOT' ? <><path className="symbol-fill" d="M-20-19 17 0-20 19Z" /><circle className="symbol-fill" cx="21" cy="0" r="4" /></> : <><path className="symbol-fill" d="M-20-19Q-5-19 17 0Q-5 19-20 19Q-8 0-20-19Z" />{type === 'XOR' && <path className="symbol" d="M-27-19Q-15 0-27 19" />}</>;
  if (type === 'CRYSTAL') symbol = <><path className="symbol" d="M-20 0h9m0-13v26m22-26v26m0-13h9M-6-18v36" /></>;
  if (type === 'THERM' || type === 'HALL') symbol = <><circle className="symbol-fill" cx="0" cy="0" r="20" /><text className="symbol-text" x="0" y="4" textAnchor="middle">{type === 'THERM' ? 'T°' : 'H'}</text></>;
  if (type === 'ULTRASONIC') symbol = <><rect className="symbol-fill" x="-21" y="-24" width="42" height="48" rx="4" /><path className="symbol" d="M-13-12q13 12 0 24m5-24q13 12 0 24m5-24q13 12 0 24" /></>;
  if (type === 'LAMP') symbol = <><circle className="symbol-fill" cx="0" cy="0" r="18" /><path className="symbol" d="m-9-9 18 18m0-18L-9 9" /></>;
  if (type === 'MOTOR') symbol = <><circle className="symbol-fill" cx="0" cy="0" r="20" /><text className="symbol-text" x="0" y="5" textAnchor="middle">M</text></>;
  if (type === 'BUZZER') symbol = <><path className="symbol-fill" d="M-16-10h8l17-9v38L-8 10h-8Z" /><path className="symbol" d="M15-9q12 9 0 18m4-25q18 16 0 32" /></>;
  const leadLines = pins.map((pin) => {
    let inner = { x: Math.sign(pin.x) * 22, y: pin.y };
    if (type === 'GND') return null;
    if (type === 'C') inner = { x: Math.sign(pin.x) * 5, y: 0 };
    if (['D', 'LED', 'ZENER'].includes(type)) inner = { x: Math.sign(pin.x) * 12, y: 0 };
    if (type === 'SW' || type === 'BTN') inner = { x: Math.sign(pin.x) * 13, y: 0 };
    if (type === 'POT' && pin.x === 0) inner = { x: 0, y: -15 };
    if (['VCVS', 'VCCS', 'CCCS', 'CCVS'].includes(type)) inner = pin.x === 0 ? { x: 0, y: Math.sign(pin.y) * 22 } : { x: Math.sign(pin.x) * 22, y: 0 };
    if (type === 'OPAMP') inner = { x: Math.sign(pin.x) * 20, y: pin.x === 0 ? Math.sign(pin.y) * 20 : pin.y };
    if (type === 'TIMER555') inner = { x: Math.sign(pin.x) * 24, y: pin.y };
    if (['AND', 'OR', 'XOR', 'NOT'].includes(type)) inner = { x: Math.sign(pin.x) * 19, y: pin.y * 0.8 };
    if (['NPN', 'PNP', 'NMOS', 'PMOS'].includes(type)) inner = { x: Math.sign(pin.x) * 13, y: pin.y * 0.5 };
    if (type === 'RELAY') inner = { x: Math.sign(pin.x) * 20, y: pin.y };
    if (type === 'XFMR') inner = { x: Math.sign(pin.x) * 18, y: pin.y };
    if (['THERM', 'HALL'].includes(type)) inner = { x: Math.sign(pin.x) * 18, y: pin.y * 0.65 };
    if (type === 'ULTRASONIC') inner = { x: Math.sign(pin.x) * 21, y: pin.y };
    const unusedControl = DEPENDENT_SOURCE_TYPES.includes(type) && component.controlMode === 'reference' && pin.x === 0;
    return <line key={`lead-${pin.x}-${pin.y}`} className={`lead ${unusedControl ? 'dependent-control-unused' : ''}`} x1={pin.x} y1={pin.y} x2={inner.x} y2={inner.y} />;
  });
  const valueLabel = componentValueLabel(component);
  const isVertical = Math.abs(Math.sin(rotation * Math.PI / 180)) > 0.999;
  const isSideLabeled = isVertical || ['VCVS', 'VCCS', 'CCCS', 'CCVS'].includes(type);
  const annotationX = isSideLabeled ? (isVertical ? 34 : 52) : 0;
  const isCurrentComponent = interactive && showMeterProbes && meterMode === 'current' && currentProbe?.kind === 'component' && currentProbe.componentId === component.id;
  return <g data-component-id={interactive ? component.id : undefined} transform={`translate(${x} ${y}) scale(${flipX} ${flipY}) rotate(${rotation})`} className={`part ${selected ? 'part-selected' : ''} ${isCurrentComponent ? 'meter-component-probed' : ''} ${interactive ? '' : 'symbol-preview'}`} onPointerDown={interactive ? (event) => onDragStart(event, component) : undefined} onClick={interactive ? (event) => { event.stopPropagation(); onSelect(component.id, null, { x, y }); } : undefined}>
    {interactive && <rect className="part-hitbox" x="-52" y="-48" width="104" height="96" />}
    {leadLines}{symbol}
    {pins.map((pin, i) => {
      const angle = rotation * Math.PI / 180;
      const rotatedX = pin.x * Math.cos(angle) - pin.y * Math.sin(angle);
      const rotatedY = pin.x * Math.sin(angle) + pin.y * Math.cos(angle);
      const at = { x: x + rotatedX * flipX, y: y + rotatedY * flipY };
      const isTwoProbeMode = meterMode !== 'current';
      const probeIndex = showMeterProbes && isTwoProbeMode ? meterProbes.findIndex((probe) => probe.componentId === component.id && probe.pinIndex === i) : -1;
      const isCurrentPin = showMeterProbes && !isTwoProbeMode && currentProbe?.kind === 'pin' && currentProbe.componentId === component.id && currentProbe.pinIndex === i;
      const unusedControl = DEPENDENT_SOURCE_TYPES.includes(type) && component.controlMode === 'reference' && i >= 2;
      const probed = probeIndex >= 0 || isCurrentPin;
      return <g key={i}>
        {interactive && activeTool === 'meter' && !unusedControl && <circle className="meter-terminal-hit" cx={pin.x} cy={pin.y} r="10" onClick={(event) => { event.stopPropagation(); onSelect(component.id, at, { x, y }, i); }} />}
        <circle className={`terminal ${unusedControl ? 'dependent-control-unused' : ''} ${probeIndex === 0 ? 'meter-positive-probe' : probeIndex === 1 ? 'meter-negative-probe' : ''} ${isCurrentPin ? 'meter-current-probe' : ''}`} cx={pin.x} cy={pin.y} r={interactive ? (probed ? 6 : 4.5) : 1.5} onClick={interactive && !unusedControl ? (event) => { event.stopPropagation(); onSelect(component.id, at, { x, y }, i, true); } : undefined} />
      </g>;
    })}
    {valueLabel && <text className="value-label" x={annotationX} y={isSideLabeled ? -7 : -32} transform={annotationTransform} textAnchor={isSideLabeled ? 'start' : 'middle'}>{valueLabel}</text>}
    {showLabels && <text className="part-label" x={annotationX} y={isSideLabeled ? 11 : isGround ? 35 : 37} transform={annotationTransform} textAnchor={isSideLabeled ? 'start' : 'middle'}>{label}</text>}
    {result && <text className="result-label" x="0" y={isGround ? 49 : 52} transform={annotationTransform} textAnchor="middle">{formatValue(result.voltage, 'V')}</text>}
  </g>;
}

const TRACE_COLORS = ['#54d9c5', '#7aa2f7', '#ff9e64', '#bb9af7', '#9ece6a', '#e0af68', '#f7768e', '#73daca', '#db4b4b', '#ff007c'];

function formatTimeAxis(seconds) {
  const abs = Math.abs(seconds);
  if (abs >= 1) return `${formatFixed3(seconds)} s`;
  if (abs >= 1e-3) return `${formatFixed3(seconds * 1e3)} ms`;
  if (abs >= 1e-6) return `${formatFixed3(seconds * 1e6)} µs`;
  return `${formatFixed3(seconds * 1e9)} ns`;
}

function TransientChart({ times, series, unit, formatValueFn = formatValue }) {
  if (!times?.length || !series?.length) return <div className="results-empty">No transient samples.</div>;
  const chartRef = useRef(null);
  const [chartWidth, setChartWidth] = useState(660);
  useEffect(() => {
    const element = chartRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setChartWidth(Math.max(420, Math.round(entry.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const W = chartWidth; const H = 240; const padL = 66; const padR = 18; const padT = 15; const padB = 30;
  const values = series.flatMap((entry) => entry.samples);
  let vMin = Math.min(0, ...values); let vMax = Math.max(0, ...values);
  if (vMax - vMin < 1e-12) { vMax += 1; vMin -= 1; }
  const tMin = times[0]; const tMax = times.at(-1) || 1;
  const x = (t) => padL + (t - tMin) / (tMax - tMin || 1) * (W - padL - padR);
  const y = (v) => padT + (1 - (v - vMin) / (vMax - vMin)) * (H - padT - padB);
  const gridY = [0, 0.25, 0.5, 0.75, 1].map((f) => vMin + f * (vMax - vMin));
  const gridX = [0, 0.25, 0.5, 0.75, 1].map((f) => tMin + f * (tMax - tMin));
  return <div className="transient-chart" ref={chartRef}>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Transient waveform">
      {gridY.map((v, i) => <line key={`gy-${i}`} className="chart-grid" x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} />)}
      {gridX.map((t, i) => <line key={`gx-${i}`} className="chart-grid" x1={x(t)} x2={x(t)} y1={padT} y2={H - padB} />)}
      <text className="chart-label" x={padL - 6} y={y(0) - 3} textAnchor="end">{formatValueFn(0, unit)}</text>
      <text className="chart-label" x={padL - 6} y={y(vMax) + 8} textAnchor="end">{formatValueFn(vMax, unit)}</text>
      <text className="chart-label" x={padL - 6} y={y(vMin) + 8} textAnchor="end">{formatValueFn(vMin, unit)}</text>
      <text className="chart-label" x={x(tMin)} y={H - 8} textAnchor="start">{formatTimeAxis(tMin)}</text>
      <text className="chart-label" x={x(tMax)} y={H - 8} textAnchor="end">{formatTimeAxis(tMax)}</text>
      {series.map((entry, i) => (
        <polyline key={entry.key || entry.node || entry.id} className="chart-trace" style={{ stroke: entry.color || TRACE_COLORS[i % TRACE_COLORS.length] }}
          points={entry.samples.map((v, k) => `${x(times[k]).toFixed(2)},${y(v).toFixed(2)}`).join(' ')} fill="none" />
      ))}
    </svg>
    <div className="chart-legend">
      {series.map((entry, i) => <span key={`lg-${entry.key || entry.node || entry.id}`}><i style={{ background: entry.color || TRACE_COLORS[i % TRACE_COLORS.length] }} />{entry.name}</span>)}
    </div>
  </div>;
}

function CircuitPreview({ circuit }) {
  const points = [
    ...(circuit?.components || []).map((component) => ({ x: component.x, y: component.y })),
    ...(circuit?.wires || []).flatMap((wire) => wireRoute(wire))
  ];
  const bounds = points.length ? {
    minX: Math.min(...points.map((point) => point.x)) - 90,
    minY: Math.min(...points.map((point) => point.y)) - 70,
    maxX: Math.max(...points.map((point) => point.x)) + 90,
    maxY: Math.max(...points.map((point) => point.y)) + 70
  } : { minX: 0, minY: 0, maxX: 600, maxY: 340 };
  return <svg className="circuit-preview-svg" viewBox={`${bounds.minX} ${bounds.minY} ${bounds.maxX - bounds.minX} ${bounds.maxY - bounds.minY}`} preserveAspectRatio="xMidYMid meet" aria-label="Schematic preview">
    <defs><pattern id="circuit-preview-dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="currentColor" /></pattern></defs>
    <rect x={bounds.minX} y={bounds.minY} width={bounds.maxX - bounds.minX} height={bounds.maxY - bounds.minY} fill="url(#circuit-preview-dots)" />
    {(circuit?.wires || []).map((wire) => <path key={wire.id} className="circuit-preview-wire" d={wirePath(wire)} />)}
    {(circuit?.components || []).map((component) => <ComponentSymbol key={component.id} component={component} selected={false} showLabels result={null} interactive={false} />)}
  </svg>;
}

function formatFixed3(value) {
  if (!Number.isFinite(value)) return '—';
  const fixed = value.toFixed(3);
  return fixed === '-0.000' ? '0.000' : fixed;
}

function formatValue(value, unit = '') {
  if (!Number.isFinite(value)) return '—';
  return `${formatFixed3(value)} ${unit}`.trim();
}
function formatComplexValue(real, imaginary, unit = '') {
  if (Math.abs(imaginary) < 1e-10) return formatValue(real, unit);
  return `${formatValue(real, unit)} ${imaginary < 0 ? '−' : '+'} j${formatValue(Math.abs(imaginary), unit)}`;
}

function componentValueLabel(component) {
  const unit = TYPES[component.type]?.unit;
  if (!unit || ['state', 'ratio', 'β', 'Vth', 'Aol'].includes(unit) || component.type === 'GND') return '';
  const value = Number(component.value);
  if (!Number.isFinite(value)) return '';
  if (value === 0) return `0.000 ${unit}`;
  const magnitude = Math.abs(value);
  const scales = [
    [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''],
    [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']
  ];
  const [scale, prefix] = scales.find(([threshold]) => magnitude >= threshold) || scales.at(-1);
  const scaled = value / scale;
  return `${formatFixed3(scaled)} ${prefix}${unit}`;
}
function componentNominalValue(component) {
  const unit = TYPES[component.type]?.unit;
  if (!unit || component.type === 'GND') return '—';
  if (['SW', 'BTN'].includes(component.type)) return Number(component.value) > 0.5 ? 'Closed' : 'Open';
  if (unit === 'ratio') return `${formatValue(Number(component.value), '')}:1`;
  return componentValueLabel(component) || formatValue(Number(component.value), unit);
}

function App() {
  const [circuit, setCircuit] = useState(EMPTY_CIRCUIT);
  const [editHistory, setEditHistory] = useState({ past: [], future: [] });
  const [selectedId, setSelectedId] = useState(null);
  const [selectedWireId, setSelectedWireId] = useState(null);
  const [multiSelectedIds, setMultiSelectedIds] = useState([]);
  const [multiSelectedWireIds, setMultiSelectedWireIds] = useState([]);
  const [activeTool, setActiveTool] = useState('select');
  const [wireStart, setWireStart] = useState(null);
  const [resultsTab, setResultsTab] = useState('components');
  const [tracePart, setTracePart] = useState('');
  const [voltageTracePart, setVoltageTracePart] = useState('');
  const [resultsHeight, setResultsHeight] = useState(() => {
    try { const saved = Number(localStorage.getItem('cm-results-h')); return Number.isFinite(saved) && saved >= 300 ? saved : 390; } catch { return 390; }
  });
  const resultsHeightRef = useRef(resultsHeight);
  const preferredResultsHeightRef = useRef(resultsHeight);
  resultsHeightRef.current = resultsHeight;
  const workbenchColumnRef = useRef(null);
  function minResultsHeightForViewport() {
    return window.innerHeight < 360 ? 74 : 94;
  }
  function maxResultsHeightForViewport() {
    const column = workbenchColumnRef.current;
    const minimum = minResultsHeightForViewport();
    if (!column) return Math.max(minimum, window.innerHeight - 260);
    const toolbarHeight = column.querySelector('.canvas-toolbar')?.getBoundingClientRect().height || 48;
    const resizeHeight = column.querySelector('.results-resize')?.getBoundingClientRect().height || 7;
    const canvasReserve = Math.min(140, Math.max(64, column.clientHeight * 0.33));
    return Math.max(minimum, column.clientHeight - toolbarHeight - resizeHeight - canvasReserve);
  }
  const startResultsResize = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const startY = event.clientY;
    const startHeight = resultsHeightRef.current;
    const pointerId = event.pointerId;
    try { handle.setPointerCapture(pointerId); } catch {}
    handle.classList.add('dragging');
    const onMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const next = Math.round(Math.min(Math.max(startHeight + (startY - moveEvent.clientY), minResultsHeightForViewport()), maxResultsHeightForViewport()));
      resultsHeightRef.current = next;
      preferredResultsHeightRef.current = next;
      setResultsHeight(next);
    };
    const onUp = () => {
      handle.classList.remove('dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      try { if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId); } catch {}
      try { localStorage.setItem('cm-results-h', String(resultsHeightRef.current)); } catch {}
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onUp, { once: true });
    window.addEventListener('pointercancel', onUp, { once: true });
  };
  const [meterMode, setMeterMode] = useState('voltage');
  const [meterProbes, setMeterProbes] = useState([]);
  const [currentProbe, setCurrentProbe] = useState(null);
  const [hoveredNodeIndex, setHoveredNodeIndex] = useState(null);
  const [pointer, setPointer] = useState(null);
  const [dragState, setDragState] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [panState, setPanState] = useState(null);
  const [marquee, setMarquee] = useState(null);
  const [analysis, setAnalysis] = useState('dc');
  const [frequency, setFrequency] = useState(1000);
  const [tstop, setTstop] = useState(0.005);
  const [tstep, setTstep] = useState(0);
  const [results, setResults] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [user, setUser] = useState(null);
  const [mcpEnabled, setMcpEnabled] = useState(false);
  const [mcpCanGenerate, setMcpCanGenerate] = useState(false);
  const [generatedMcpToken, setGeneratedMcpToken] = useState('');
  const [projectId, setProjectId] = useState(null);
  const [isSharedView, setIsSharedView] = useState(false);
  const [projectName, setProjectName] = useState('Untitled circuit');
  const [workspaceNameEditing, setWorkspaceNameEditing] = useState(false);
  const [workspaceNameDraft, setWorkspaceNameDraft] = useState('');
  const [saved, setSaved] = useState(false);
  const [showProjects, setShowProjects] = useState(false);
  const [projectPreview, setProjectPreview] = useState(null);
  const [renamingPreview, setRenamingPreview] = useState(false);
  const [previewNameDraft, setPreviewNameDraft] = useState('');
  const [projects, setProjects] = useState([]);
  const [showSettings, setShowSettings] = useState(false);
  const [analyticsOn, setAnalyticsOn] = useState(() => analyticsOptedIn());
  const [firebaseReady, setFirebaseReady] = useState(false);
  const [showResults, setShowResults] = useState(true);
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [search, setSearch] = useState('');
  const [appMenu, setAppMenu] = useState('');
  const [appSubmenu, setAppSubmenu] = useState('');
  const [contextMenu, setContextMenu] = useState(null);
  const [contextSubmenu, setContextSubmenu] = useState('');
  const [recentCircuits, setRecentCircuits] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cm-recents') || '[]'); } catch { return []; }
  });
  const [clipboardData, setClipboardData] = useState(null);
  const [settings, setSettings] = useState(() => {
    try { return { grid: true, snap: true, showLabels: true, theme: 'dark', frequency: 1000, ...JSON.parse(localStorage.getItem('cm-settings') || '{}') }; }
    catch { return { grid: true, snap: true, showLabels: true, theme: 'dark', frequency: 1000 }; }
  });
  const svgRef = useRef(null);
  const canvasRef = useRef(null);
  const searchInputRef = useRef(null);
  const spaceDownRef = useRef(false);
  const suppressClickRef = useRef(false);
  const circuitRef = useRef(circuit);
  const editHistoryRef = useRef(editHistory);
  const analysisRef = useRef(analysis);
  const frequencyRef = useRef(frequency);
  const tstopRef = useRef(tstop);
  const tstepRef = useRef(tstep);
  analysisRef.current = analysis;
  frequencyRef.current = frequency;
  tstopRef.current = tstop;
  tstepRef.current = tstep;
  const dragStateRef = useRef(null);
  const wireDragRef = useRef(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const canvasAspect = canvasSize.width > 0 && canvasSize.height > 0 ? canvasSize.width / canvasSize.height : 1200 / 700;
  const canvasView = (() => {
    const width = Math.max(1200, 700 * canvasAspect);
    const height = Math.max(700, 1200 / canvasAspect);
    return { minX: 600 - width / 2, minY: 350 - height / 2, width, height };
  })();
  const selected = circuit.components.find((item) => item.id === selectedId);
  const dependentControlReference = selected?.controlReferenceId ? circuit.components.find((part) => part.id === selected.controlReferenceId) : null;
  const dependentControlOptions = selected && DEPENDENT_SOURCE_TYPES.includes(selected.type)
    ? circuit.components.filter((part) => {
      if (part.id === selected.id || !SOLVER_SUPPORTED_TYPES.includes(part.type)) return false;
      if (!CURRENT_CONTROLLED_TYPES.includes(selected.type)) return part.type !== 'GND' && componentPinOffsets(part.type).length >= 2;
      return ['V', 'AC', 'BATT', 'CLK', 'I', 'VCVS', 'CCVS'].includes(part.type)
        || (analysis === 'dc' && part.type === 'L')
        || (['SW', 'BTN'].includes(part.type) && Number(part.value) > 0.5);
    })
    : [];
  const resultById = useMemo(() => new Map((results?.components || []).map((item) => [item.id, item])), [results]);
  const hoveredNode = results?.nodes.find((node) => node.index === hoveredNodeIndex);
  const meterReadout = useMemo(() => {
    try {
      const meterAnalysis = analysis === 'tran' ? 'dc' : analysis;
      if (meterMode === 'current') {
        if (!currentProbe) return null;
        if (currentProbe.kind === 'wire') {
          const measured = measureWireCurrent(circuit, currentProbe.wireId, currentProbe.point, { analysis: meterAnalysis, frequency });
          if (measured.error) return { mode: 'current', error: measured.error };
          return { mode: 'current', unit: 'A', value: measured.current, real: measured.real, imaginary: measured.imaginary, from: measured.from, to: measured.to, point: measured.point, analysis: meterAnalysis };
        }
        const solution = simulateCircuit(circuit, { analysis: meterAnalysis, frequency });
        const part = circuit.components.find((item) => item.id === currentProbe.componentId);
        const compResult = solution.components.find((item) => item.id === currentProbe.componentId);
        if (!part || !compResult) return { mode: 'current', error: 'Probed element is no longer in the circuit.' };
        const pins = componentPins(part);
        if (currentProbe.kind === 'pin') {
          const [re = 0, im = 0] = compResult.terminalCurrents?.[currentProbe.pinIndex] || [0, 0];
          const pinAt = pins[currentProbe.pinIndex];
          const center = { x: part.x, y: part.y };
          return {
            mode: 'current',
            unit: 'A',
            value: Math.hypot(re, im),
            real: re,
            imaginary: im,
            directionLabel: meterAnalysis === 'ac' ? 'RMS port current' : re >= 0 ? 'Entering component at pin' : 'Leaving component at pin',
            point: pinAt,
            from: pinAt ? (re >= 0 ? pinAt : center) : null,
            to: pinAt ? (re >= 0 ? center : pinAt) : null,
            analysis
          };
        }
        return {
          mode: 'current',
          unit: 'A',
          value: compResult.current,
          real: compResult.currentReal,
          imaginary: compResult.currentImaginary,
          point: { x: part.x, y: part.y },
          from: pins.length >= 2 ? (compResult.currentReal >= 0 ? pins[0] : pins[1]) : null,
          to: pins.length >= 2 ? (compResult.currentReal >= 0 ? pins[1] : pins[0]) : null,
          analysis: meterAnalysis
        };
      }
      if (meterProbes.length < 2) return null;
      if (meterMode === 'resistance') {
        const measured = measureResistance(circuit, meterProbes[0], meterProbes[1]);
        if (measured.error) return { mode: 'resistance', error: measured.error };
        return { mode: 'resistance', unit: 'Ω', value: measured.resistance, analysis: meterAnalysis };
      }
      const solution = simulateCircuit(circuit, { analysis: meterAnalysis, frequency });
      const nodeIndexForProbe = (probe) => probe.wireId
        ? solution.wireNodes.find((wire) => wire.wireId === probe.wireId)?.nodeIndex
        : solution.terminalNodes.find((terminal) => terminal.componentId === probe.componentId && terminal.pinIndex === probe.pinIndex)?.nodeIndex;
      const nodeAIndex = nodeIndexForProbe(meterProbes[0]); const nodeBIndex = nodeIndexForProbe(meterProbes[1]);
      if (!Number.isInteger(nodeAIndex) || !Number.isInteger(nodeBIndex)) return { mode: 'voltage', error: 'A probe is no longer attached to a circuit node.' };
      const nodeA = solution.nodes.find((node) => node.index === nodeAIndex) || { real: 0, imaginary: 0 };
      const nodeB = solution.nodes.find((node) => node.index === nodeBIndex) || { real: 0, imaginary: 0 };
      const dReal = nodeA.real - nodeB.real;
      const dImag = nodeA.imaginary - nodeB.imaginary;
      const voltage = meterAnalysis === 'ac' ? Math.hypot(dReal, dImag) : dReal;
      const phase = meterAnalysis === 'ac' ? Math.atan2(dImag, dReal) * 180 / Math.PI : 0;
      return { mode: 'voltage', unit: 'V', value: voltage, phase, analysis: meterAnalysis };
    } catch (error) { return { mode: meterMode, error: error.message || 'Circuit cannot be measured.' }; }
  }, [circuit, analysis, frequency, meterMode, meterProbes, currentProbe]);
  function recordHistory(snapshot = circuitRef.current) {
    const next = { past: [...editHistoryRef.current.past, snapshot].slice(-100), future: [] };
    editHistoryRef.current = next;
    setEditHistory(next);
  }
  function updateCircuit(next, { record = true } = {}) {
    const requested = typeof next === 'function' ? next(circuitRef.current) : next;
    const normalizedComponents = requested?.components ? ensureUniqueReferenceLabels(requested.components) : null;
    const resolved = normalizedComponents && normalizedComponents !== requested.components ? { ...requested, components: normalizedComponents } : requested;
    if (resolved === circuitRef.current) return;
    if (record) recordHistory();
    circuitRef.current = resolved;
    setCircuit(resolved); setSaved(false); setResults(null);
  }
  function replaceCircuit(next, isSaved = false) {
    next = next?.components ? { ...next, components: ensureUniqueReferenceLabels(next.components) } : next;
    circuitRef.current = next; setCircuit(next);
    const cleared = { past: [], future: [] }; editHistoryRef.current = cleared; setEditHistory(cleared);
    setSaved(isSaved); setResults(null);
  }
  function undoCircuit() {
    if (!editHistoryRef.current.past.length) return;
    const current = circuitRef.current;
    const previous = editHistoryRef.current.past.at(-1);
    const next = { past: editHistoryRef.current.past.slice(0, -1), future: [current, ...editHistoryRef.current.future].slice(0, 100) };
    editHistoryRef.current = next; setEditHistory(next); circuitRef.current = previous; setCircuit(previous); setSaved(false); setResults(null);
  }
  function redoCircuit() {
    if (!editHistoryRef.current.future.length) return;
    const current = circuitRef.current;
    const nextCircuit = editHistoryRef.current.future[0];
    const next = { past: [...editHistoryRef.current.past, current].slice(-100), future: editHistoryRef.current.future.slice(1) };
    editHistoryRef.current = next; setEditHistory(next); circuitRef.current = nextCircuit; setCircuit(nextCircuit); setSaved(false); setResults(null);
  }

  useEffect(() => {
    fetch('/api/auth/me').then((response) => response.json()).then((data) => setUser(data.user)).catch(() => {});
    fetch('/api/mcp/info').then((response) => response.json()).then((data) => { setMcpEnabled(Boolean(data.enabled)); setMcpCanGenerate(Boolean(data.canGenerate)); }).catch(() => {});
    initFirebase().then((status) => setFirebaseReady(status === 'active'));
    setFrequency(settings.frequency);
    const sharedMatch = window.location.pathname.match(/^\/circuit\/([0-9a-f-]{36})\/?$/i);
    if (sharedMatch) {
      setIsSharedView(true);
      loadSharedCircuit(sharedMatch[1]);
    }
    const params = new URLSearchParams(location.search);
    if (params.has('auth')) {
      setToast(params.get('auth') === 'failed' ? 'Google sign in could not be completed.' : 'Sign in was cancelled.');
      history.replaceState(null, '', location.pathname);
    }
  }, []);
  useEffect(() => {
    if (!user) return;
    logCmEvent('sign_in', { method: 'google' });
    fetch('/api/mcp/info').then((response) => response.json()).then((data) => { setMcpEnabled(Boolean(data.enabled)); setMcpCanGenerate(Boolean(data.canGenerate)); }).catch(() => {});
  }, [user]);
  useEffect(() => { localStorage.setItem('cm-settings', JSON.stringify(settings)); document.documentElement.dataset.theme = settings.theme; }, [settings]);
  useEffect(() => { setResults(null); }, [analysis, frequency, tstop, tstep]);
  useEffect(() => { localStorage.setItem('cm-recents', JSON.stringify(recentCircuits.slice(0, 8))); }, [recentCircuits]);
  useEffect(() => { if (!toast) return undefined; const timer = setTimeout(() => setToast(''), 2800); return () => clearTimeout(timer); }, [toast]);
  useEffect(() => {
    const onKey = (event) => {
      if (event.key === 'Escape') {
        event.target.blur?.();
        if (contextMenu || appMenu || showProjects || showSettings) { setContextMenu(null); setAppMenu(''); setShowProjects(false); setShowSettings(false); return; }
        setActiveTool('select'); setWireStart(null); setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); setMarquee(null); return;
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveProject(); return; }
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
      const key = event.key.toLowerCase();
      if (event.code === 'Space') { event.preventDefault(); spaceDownRef.current = true; return; }
      if ((event.metaKey || event.ctrlKey) && key === 'z') { event.preventDefault(); if (event.shiftKey) redoCircuit(); else undoCircuit(); return; }
      if ((event.metaKey || event.ctrlKey) && key === 'y') { event.preventDefault(); redoCircuit(); return; }
      if ((event.metaKey || event.ctrlKey) && key === 'o') { event.preventDefault(); openProjects(); return; }
      if ((event.metaKey || event.ctrlKey) && key === 'n') { event.preventDefault(); startNewCircuit(); return; }
      if ((event.metaKey || event.ctrlKey) && key === 'c') { event.preventDefault(); copySelected(); return; }
      if ((event.metaKey || event.ctrlKey) && key === 'x') { event.preventDefault(); copySelected(); removeSelected(); return; }
      if ((event.metaKey || event.ctrlKey) && key === 'v') { event.preventDefault(); pastePart(); return; }
      if ((event.metaKey || event.ctrlKey) && key === 'd') { event.preventDefault(); duplicateSelected(); return; }
      if ((event.metaKey || event.ctrlKey) && (key === '+' || key === '=')) { event.preventDefault(); setZoom((value) => Math.min(2.5, value * 1.15)); return; }
      if ((event.metaKey || event.ctrlKey) && key === '-') { event.preventDefault(); setZoom((value) => Math.max(0.45, value / 1.15)); return; }
      if (event.key === '/' && !showProjects && !showSettings) { event.preventDefault(); searchInputRef.current?.focus(); return; }
      if (event.key === 'Enter' && !showProjects && !showSettings && document.activeElement === document.body) { event.preventDefault(); runSimulation(); return; }
      if (event.key === 'Backspace' || event.key === 'Delete') { removeSelected(); return; }
      if (key === 'r' && selected && activeTool === 'select') { event.preventDefault(); rotateSelected(); return; }
      if (key === 's') { setActiveTool('select'); setWireStart(null); setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); return; }
      if (key === 'h') { setActiveTool('pan'); setWireStart(null); return; }
      if (key === 'f') { fitView(); return; }
      const shortcutType = Object.keys(TYPES).find((type) => TYPES[type].shortcut?.toLowerCase() === key);
      if (shortcutType) { setActiveTool(shortcutType); setWireStart(null); setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); return; }
      if (key === 'w') { setActiveTool('wire'); setWireStart(null); setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); return; }
    };
    const onKeyUp = (event) => { if (event.code === 'Space') spaceDownRef.current = false; };
    const onBlur = () => { spaceDownRef.current = false; };
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKeyUp); window.removeEventListener('blur', onBlur); };
  });
  useEffect(() => {
    const element = canvasRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => setCanvasSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const column = workbenchColumnRef.current;
    if (!column) return undefined;
    const clampPanelToViewport = () => {
      const minimum = minResultsHeightForViewport();
      const next = Math.min(Math.max(minimum, preferredResultsHeightRef.current), maxResultsHeightForViewport());
      if (next === resultsHeightRef.current) return;
      resultsHeightRef.current = next;
      setResultsHeight(next);
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(clampPanelToViewport);
    observer?.observe(column);
    window.addEventListener('resize', clampPanelToViewport);
    clampPanelToViewport();
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', clampPanelToViewport);
    };
  }, []);
  useEffect(() => {
    const onOutsidePointer = (event) => {
      if (event.target.closest?.('.menubar, .windows-menu')) return;
      setAppMenu(''); setContextMenu(null); setContextSubmenu('');
    };
    document.addEventListener('pointerdown', onOutsidePointer);
    return () => document.removeEventListener('pointerdown', onOutsidePointer);
  });
  useEffect(() => {
    const element = svgRef.current;
    if (!element) return undefined;
    const onWheel = (event) => handleCanvasWheel(event);
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  });

  async function loadProjects() {
    if (!user) { setProjects([]); return; }
    try { const response = await fetch('/api/projects'); const data = await response.json(); setProjects(data.projects || []); }
    catch { setToast('Could not load saved projects.'); }
  }
  function rememberRecent(project) {
    setRecentCircuits((current) => [project, ...current.filter((item) => item.id !== project.id)].slice(0, 8));
  }
  async function saveProject({ asNew = false } = {}) {
    if (!user) { setToast('Sign in with Google before saving this circuit.'); return; }
    if (busy) return;
    setBusy(true);
    try {
      const targetId = asNew || isSharedView ? null : projectId;
      const method = targetId ? 'PUT' : 'POST';
      const response = await fetch(targetId ? `/api/projects/${targetId}` : '/api/projects', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: projectName, circuit }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Save failed.');
      if (data.project?.id) { setProjectId(data.project.id); rememberRecent({ id: data.project.id, name: data.project.name || projectName, updatedAt: data.project.updatedAt || new Date().toISOString() }); }
      if (isSharedView) { setIsSharedView(false); history.replaceState(null, '', '/'); }
      setSaved(true);
      logCmEvent('circuit_saved', { as_new: Boolean(asNew), components: circuitRef.current.components.length, wires: circuitRef.current.wires.length });
      setToast('Circuit saved to your workspace.');
    } catch (error) { setToast(error.message || 'Could not save the circuit.'); }
    finally { setBusy(false); }
  }
  async function openProjects() {
    if (!user) { setProjects([]); setShowProjects(true); return; }
    await loadProjects(); setShowProjects(true);
  }
  async function openProjectPreview(project) {
    setProjectPreview({ ...project, loading: true }); setRenamingPreview(false); setPreviewNameDraft(project.name);
    try {
      const response = await fetch(`/api/projects/${project.id}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Circuit preview could not be loaded.');
      setProjectPreview({ ...data.project, loading: false });
      setPreviewNameDraft(data.project.name);
    } catch (error) {
      setProjectPreview(null); setToast(error.message || 'Circuit preview could not be loaded.');
    }
  }
  async function persistProjectName(id, name) {
    const response = await fetch(`/api/projects/${id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Circuit could not be renamed.');
    const updatedAt = data.project.updatedAt || new Date().toISOString();
    setProjects((current) => current.map((project) => project.id === id ? { ...project, name, updatedAt } : project));
    setRecentCircuits((current) => current.map((project) => project.id === id ? { ...project, name, updatedAt } : project));
    if (projectId === id) setProjectName(name);
    return { ...data.project, updatedAt };
  }
  function beginWorkspaceRename() {
    setWorkspaceNameDraft(projectName);
    setWorkspaceNameEditing(true);
  }
  async function commitWorkspaceRename() {
    const name = workspaceNameDraft.trim().slice(0, 80) || 'Untitled circuit';
    setWorkspaceNameEditing(false);
    if (name === projectName) return;
    if (projectId && user && !isSharedView) {
      try { await persistProjectName(projectId, name); setToast('Circuit renamed.'); }
      catch (error) { setToast(error.message); }
    } else {
      setProjectName(name); setSaved(false);
    }
  }
  async function commitPreviewRename() {
    if (!projectPreview || !user) return;
    const name = previewNameDraft.trim().slice(0, 80);
    if (!name) { setToast('Circuit name cannot be empty.'); return; }
    try {
      const updated = await persistProjectName(projectPreview.id, name);
      setProjectPreview((current) => current ? { ...current, name: updated.name, updatedAt: updated.updatedAt } : current);
      setRenamingPreview(false); setToast('Circuit renamed.');
    } catch (error) { setToast(error.message); }
  }
  async function deleteSavedProject(project) {
    if (!user || !project) return;
    if (!window.confirm(`Delete “${project.name}”? This cannot be undone.`)) return;
    try {
      const response = await fetch(`/api/projects/${project.id}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Circuit could not be deleted.');
      setProjects((current) => current.filter((item) => item.id !== project.id));
      setRecentCircuits((current) => current.filter((item) => item.id !== project.id));
      if (projectId === project.id) { setProjectId(null); setSaved(false); }
      setProjectPreview(null); setToast('Circuit deleted from your account.');
    } catch (error) { setToast(error.message || 'Circuit could not be deleted.'); }
  }
  async function copyProjectLink(id) {
    const shareUrl = `${window.location.origin}/circuit/${id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      logCmEvent('share_link_copied');
      setToast('Share link copied to clipboard. Anyone with the link can view this circuit.');
    } catch { window.prompt('Copy this share link:', shareUrl); }
  }
  async function loadSharedCircuit(id) {
    try {
      const response = await fetch(`/api/shared/${encodeURIComponent(id)}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Shared circuit could not be loaded.');
      replaceCircuit(normalizeCircuitGrid(data.project.circuit), true);
      logCmEvent('shared_circuit_opened', { components: data.project.circuit?.components?.length || 0 });
      setProjectId(null); setProjectName(data.project.name || 'Shared circuit'); setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); setLibraryOpen(false); setShowResults(true);
      setToast('Shared circuit loaded. Saving creates a copy in your Google account.');
    } catch (error) {
      setIsSharedView(false); setToast(error.message || 'Shared circuit could not be loaded.');
      history.replaceState(null, '', '/');
    }
  }
  async function copyShareLink() {
    if (!isSharedView && !user) { setToast('Sign in with Google to share your saved circuits.'); return; }
    if (!isSharedView && !projectId) { setToast('Save this circuit to your Google account before sharing it.'); return; }
    if (isSharedView) {
      try { await navigator.clipboard.writeText(window.location.href); setToast('Share link copied to clipboard.'); }
      catch { window.prompt('Copy this share link:', window.location.href); }
      return;
    }
    await copyProjectLink(projectId);
  }
  async function openProject(id) {
    try {
      const response = await fetch(`/api/projects/${id}`); const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Project could not be opened.');
      replaceCircuit(normalizeCircuitGrid(data.project.circuit), true); setProjectId(data.project.id); setIsSharedView(false); setProjectName(data.project.name); setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); setShowProjects(false); setProjectPreview(null);
      logCmEvent('project_opened', { components: data.project.circuit?.components?.length || 0 });
      if (window.location.pathname.startsWith('/circuit/')) history.replaceState(null, '', '/');
      rememberRecent({ id: data.project.id, name: data.project.name, updatedAt: data.project.updatedAt }); setAppMenu(''); setContextMenu(null);
    } catch (error) { setToast(error.message); }
  }
  function startNewCircuit() {
    replaceCircuit({ ...EMPTY_CIRCUIT, components: [], wires: [] }); setProjectId(null); setProjectName('Untitled circuit');
    setIsSharedView(false); if (window.location.pathname.startsWith('/circuit/')) history.replaceState(null, '', '/');
    setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); setActiveTool('select'); setShowProjects(false); setAppMenu(''); setPan({ x: 0, y: 0 }); setZoom(1);
  }
  function openExample(example) {
    replaceCircuit(JSON.parse(JSON.stringify(example.circuit))); setProjectId(null); setProjectName(example.name); setAnalysis(example.analysis);
    setIsSharedView(false); if (window.location.pathname.startsWith('/circuit/')) history.replaceState(null, '', '/');
    setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); setActiveTool('select'); setAppMenu(''); setContextMenu(null); setPan({ x: 0, y: 0 }); setZoom(1);
    setToast(`Loaded example: ${example.name}.`);
  }
  function exportCircuit() {
    const blob = new Blob([JSON.stringify({ name: projectName, circuit }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'circuit'}.json`; anchor.click(); URL.revokeObjectURL(url); setAppMenu('');
  }
  async function runSimulation() {
    const circuitSnapshot = circuitRef.current;
    const analysisSnapshot = analysisRef.current;
    const frequencySnapshot = frequencyRef.current;
    const tstopSnapshot = tstopRef.current;
    const tstepSnapshot = tstepRef.current;
    setBusy(true); setShowResults(true); setResults(null);
    try {
      const response = await fetch('/api/simulate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ circuit: circuitSnapshot, options: { analysis: analysisSnapshot, frequency: frequencySnapshot, tstop: tstopSnapshot, tstep: tstepSnapshot } }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Simulation failed.');
      if (circuitRef.current !== circuitSnapshot || analysisRef.current !== analysisSnapshot || frequencyRef.current !== frequencySnapshot) return;
      setResults(data); setToast(analysisSnapshot === 'tran' ? `Transient analysis complete · ${data.points} samples.` : `${analysisSnapshot.toUpperCase()} analysis complete.`);
      setResultsTab(analysisSnapshot === 'tran' ? 'time' : 'components');
      logCmEvent('simulation_run', { analysis: analysisSnapshot, frequency_hz: frequencySnapshot, components: circuitSnapshot.components.length, wires: circuitSnapshot.wires.length, success: true });
    } catch (error) {
      if (circuitRef.current !== circuitSnapshot || analysisRef.current !== analysisSnapshot || frequencyRef.current !== frequencySnapshot) return;
      setResults(null); setToast(error.message || 'Server simulation failed.');
      logCmEvent('simulation_run', { analysis: analysisSnapshot, frequency_hz: frequencySnapshot, components: circuitSnapshot.components.length, wires: circuitSnapshot.wires.length, success: false });
    }
    finally { setBusy(false); }
  }
  function removeSelected() {
    const componentIds = new Set([...multiSelectedIds, ...(selectedId ? [selectedId] : [])]);
    const wireIds = new Set([...multiSelectedWireIds, ...(selectedWireId ? [selectedWireId] : [])]);
    if (!componentIds.size && !wireIds.size) return;
    const removed = circuit.components.filter((part) => componentIds.has(part.id));
    const pins = removed.flatMap(componentPins);
    const isConnected = (wire) => wireRoute(wire).some((endpoint) => pins.some((pin) => Math.hypot(endpoint.x - pin.x, endpoint.y - pin.y) <= 10));
    updateCircuit({ ...circuit, components: circuit.components.filter((part) => !componentIds.has(part.id)), wires: circuit.wires.filter((wire) => !wireIds.has(wire.id) && !isConnected(wire)) });
    setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]);
  }
  function addComponent(type, at, { oneShot = false } = {}) {
    if (!TYPES[type]) return;
    const count = circuit.components.filter((component) => component.type === type).length + 1;
    const suggestedLabel = type === 'GND' ? `GND${count > 1 ? count : ''}` : `${componentDesignator(type)}${count}`;
    const label = uniqueReferenceLabel(suggestedLabel, type, circuit.components);
    const component = { id: makeId(type.toLowerCase()), type, label, value: TYPES[type].value, x: at.x, y: at.y, rotation: 0, ...(type === 'POT' ? { wiper: 0.5 } : {}), ...(DEPENDENT_SOURCE_TYPES.includes(type) ? { controlMode: 'pins', controlReferenceId: '' } : {}) };
    updateCircuit({ ...circuit, components: [...circuit.components, component] });
    logCmEvent('component_placed', { type });
    setSelectedId(component.id); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); if (oneShot) setActiveTool('select');
  }
  function canvasViewPoint(event) {
    const svg = svgRef.current;
    const matrix = svg.getScreenCTM();
    const point = svg.createSVGPoint();
    point.x = event.clientX; point.y = event.clientY;
    const local = point.matrixTransform(matrix.inverse());
    return { x: local.x, y: local.y };
  }
  function canvasPoint(event, snap = settings.snap) {
    const view = canvasViewPoint(event);
    const x = 600 + (view.x - 600 - pan.x) / zoom;
    const y = 350 + (view.y - 350 - pan.y) / zoom;
    return { x: snap ? roundGrid(x) : x, y: snap ? roundGrid(y) : y };
  }
  function handleCanvasClick(event) {
    if (suppressClickRef.current) { suppressClickRef.current = false; return; }
    if (activeTool === 'pan' || panState) return;
    if (activeTool === 'inspect' || activeTool === 'meter') return;
    const at = canvasPoint(event);
    if (TYPES[activeTool]) { addComponent(activeTool, at); return; }
    if (activeTool === 'wire') { connectWirePoint(at); return; }
    setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]);
  }
  function connectWirePoint(at) {
    if (settings.snap) at = { x: roundGrid(at.x), y: roundGrid(at.y) };
    if (!wireStart) setWireStart(at);
    else if (Math.hypot(at.x - wireStart.x, at.y - wireStart.y) > 5) {
      const points = cleanWireRoute(smartOrthogonalWirePoints(wireStart, at, circuit.components, circuit.wires));
      const wire = { id: makeId('wire'), x1: wireStart.x, y1: wireStart.y, x2: at.x, y2: at.y, ...(points.length > 2 ? { points } : {}) };
      const endsAtPin = circuit.components.some((component) => componentPins(component).some((pin) => Math.hypot(pin.x - at.x, pin.y - at.y) <= 1));
      updateCircuit({ ...circuit, wires: [...circuit.wires, wire] });
      if (endsAtPin) { setWireStart(null); setActiveTool('select'); }
      else setWireStart(at);
    }
  }
  function inspectNodeAt(at) {
    if (!results) { setHoveredNodeIndex(null); return; }
    const threshold = 10 / zoom;
    const terminal = results.terminalNodes
      .map((item) => ({ ...item, distance: Math.hypot(item.x - at.x, item.y - at.y) }))
      .filter((item) => item.distance <= threshold)
      .sort((a, b) => a.distance - b.distance)[0];
    if (terminal) { setHoveredNodeIndex(terminal.nodeIndex); return; }
    let nearest = null;
    for (const wire of circuit.wires) {
      const hit = nearestWirePoint(wire, at);
      if (hit && hit.distance <= threshold && (!nearest || hit.distance < nearest.distance)) {
        nearest = { distance: hit.distance, nodeIndex: results.wireNodes.find((item) => item.wireId === wire.id)?.nodeIndex };
      }
    }
    setHoveredNodeIndex(nearest?.nodeIndex ?? null);
  }
  function addMeterProbe(probe) {
    setMeterProbes((current) => current.length < 2 ? [...current, probe] : [probe]);
    setResultsTab('meter'); setShowResults(true);
  }
  function addCurrentProbe(probe) {
    setCurrentProbe(probe);
    setResultsTab('meter'); setShowResults(true);
  }
  function switchMeterMode(nextMode) {
    setMeterMode(nextMode);
    if (nextMode === 'current' && !currentProbe) {
      if (meterProbes.length === 2 && meterProbes[0].componentId && meterProbes[0].componentId === meterProbes[1].componentId) {
        setCurrentProbe({ kind: 'component', componentId: meterProbes[0].componentId });
      } else if (meterProbes.length === 1) {
        const first = meterProbes[0];
        setCurrentProbe(first.wireId ? { kind: 'wire', wireId: first.wireId, point: first.point } : { kind: 'pin', componentId: first.componentId, pinIndex: first.pinIndex });
      }
    }
  }
  function clearActiveMeterProbes() {
    if (meterMode === 'current') setCurrentProbe(null);
    else setMeterProbes([]);
  }
  function splitWireAt(wireId, event) {
    event.stopPropagation();
    if (activeTool !== 'select') return;
    const wire = circuitRef.current.wires.find((item) => item.id === wireId);
    if (!wire) return;
    const at = canvasPoint(event, false);
    let route = cleanWireRoute(wireRoute(wire));
    if (route.length < 2) return;
    const hit = nearestWirePoint(wireFromRoute(route, wire.id), at);
    if (!hit || hit.distance > 12 / zoom) return;
    const vertexIndex = route.findIndex((point, index) => index > 0 && index < route.length - 1 && Math.hypot(point.x - hit.x, point.y - hit.y) < 1 / zoom);
    let joint = vertexIndex >= 0 ? { ...route[vertexIndex] } : { x: hit.x, y: hit.y };
    let segmentIndex = hit.segmentIndex;
    if (vertexIndex < 0) {
      const a = route[segmentIndex]; const b = route[segmentIndex + 1];
      if (!a || !b) return;
      if (settings.snap) {
        if (Math.abs(a.y - b.y) < 0.01) joint = { x: Math.max(Math.min(a.x, b.x) + GRID_STEP, Math.min(Math.max(a.x, b.x) - GRID_STEP, roundGrid(joint.x))), y: a.y };
        else joint = { x: a.x, y: Math.max(Math.min(a.y, b.y) + GRID_STEP, Math.min(Math.max(a.y, b.y) - GRID_STEP, roundGrid(joint.y))) };
      }
      if (Math.hypot(joint.x - a.x, joint.y - a.y) < 2 || Math.hypot(joint.x - b.x, joint.y - b.y) < 2) return;
    }
    if (Math.hypot(joint.x - route[0].x, joint.y - route[0].y) < 1 || Math.hypot(joint.x - route.at(-1).x, joint.y - route.at(-1).y) < 1) return;
    let before; let after;
    if (vertexIndex >= 0) {
      before = route.slice(0, vertexIndex + 1);
      after = route.slice(vertexIndex);
    } else {
      before = route.slice(0, segmentIndex + 1).concat(joint);
      after = [joint, ...route.slice(segmentIndex + 1)];
    }
    const first = wireFromRoute(before); const second = wireFromRoute(after);
    updateCircuit((current) => ({ ...current, wires: current.wires.filter((item) => item.id !== wireId).concat(first, second) }));
    setSelectedWireId(null); setMultiSelectedWireIds([]);
    setToast('Wire split at a new junction.');
  }
  function handleSelectComponent(id, terminal, at = null, pinIndex = null, isPinClick = false) {
    if (suppressClickRef.current) { suppressClickRef.current = false; return; }
    if (activeTool === 'inspect') return;
    if (activeTool === 'meter') {
      if (meterMode === 'current') {
        if (Number.isInteger(pinIndex)) addCurrentProbe({ kind: 'pin', componentId: id, pinIndex });
        else addCurrentProbe({ kind: 'component', componentId: id });
      } else if (Number.isInteger(pinIndex)) {
        addMeterProbe({ kind: 'pin', componentId: id, pinIndex });
      }
      return;
    }
    setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]);
    if (TYPES[activeTool] && at) { addComponent(activeTool, at); return; }
    if (activeTool === 'wire' && terminal) {
      const pt = settings.snap ? { x: roundGrid(terminal.x), y: roundGrid(terminal.y) } : terminal;
      connectWirePoint(pt);
      return;
    }
    // Auto-start wiring when clicking an unconnected pin in select mode
    if (isPinClick && activeTool === 'select' && terminal && Number.isInteger(pinIndex)) {
      const pt = settings.snap ? { x: roundGrid(terminal.x), y: roundGrid(terminal.y) } : terminal;
      const isConnected = circuitRef.current.wires.some((wire) => {
        const route = wireRoute(wire);
        const ep1 = route[0];
        const ep2 = route[route.length - 1];
        return Math.hypot(ep1.x - pt.x, ep1.y - pt.y) <= 10 || Math.hypot(ep2.x - pt.x, ep2.y - pt.y) <= 10;
      });
      if (!isConnected) {
        setActiveTool('wire');
        setWireStart(pt);
        setSelectedId(null);
        return;
      }
    }
    setSelectedId(id);
  }
  function handleDragStart(event, component) {
    if (activeTool !== 'select' || event.button !== 0 || spaceDownRef.current) return;
    event.stopPropagation();
    const at = canvasPoint(event);
    setSelectedId(component.id); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]);
    const nextDrag = { id: component.id, dx: at.x - component.x, dy: at.y - component.y, historyRecorded: false };
    dragStateRef.current = nextDrag;
    setDragState(nextDrag);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function handleWireDragStart(event, wire) {
    if (activeTool !== 'select' || event.button !== 0 || spaceDownRef.current) return;
    event.stopPropagation();
    const at = canvasPoint(event, false);
    const route = cleanWireRoute(wireRoute(wire));
    const hit = nearestWirePoint(wireFromRoute(route, wire.id), at);
    if (!hit) return;
    const a = route[hit.segmentIndex]; const b = route[hit.segmentIndex + 1];
    if (!a || !b) return;
    const horizontal = Math.abs(a.y - b.y) <= Math.abs(a.x - b.x);
    wireDragRef.current = { id: wire.id, route, segmentIndex: hit.segmentIndex, horizontal, startAt: at, base: horizontal ? a.y : a.x, anchors: wireBranchAnchors(circuitRef.current, wire, hit.segmentIndex), moved: false };
    setSelectedWireId(wire.id); setSelectedId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]);
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function handlePointerMove(event) {
    const at = canvasPoint(event);
    setPointer(at);
    if (activeTool === 'inspect') inspectNodeAt(canvasPoint(event, false));
    else setHoveredNodeIndex(null);
    if (panState) {
      const matrix = svgRef.current.getScreenCTM();
      setPan((current) => ({ x: current.x + (event.clientX - panState.clientX) / matrix.a, y: current.y + (event.clientY - panState.clientY) / matrix.d }));
      setPanState({ ...panState, clientX: event.clientX, clientY: event.clientY });
      return;
    }
    if (marquee?.pointerId === event.pointerId) {
      setMarquee({ ...marquee, current: canvasPoint(event, false) });
      return;
    }
    const wireDrag = wireDragRef.current;
    if (wireDrag) {
      const delta = wireDrag.horizontal ? at.y - wireDrag.startAt.y : at.x - wireDrag.startAt.x;
      const rawTarget = wireDrag.base + delta;
      const target = settings.snap ? roundGrid(rawTarget) : rawTarget;
      if (Math.abs(target - wireDrag.base) < 0.01) return;
      const shifted = shiftWireSegment(wireDrag.route, wireDrag.segmentIndex, wireDrag.horizontal, target);
      const nextRoute = preserveWireBranches(shifted, wireDrag.horizontal, target, wireDrag.anchors);
      const current = circuitRef.current;
      const currentWire = current.wires.find((item) => item.id === wireDrag.id);
      if (!currentWire) return;
      const replacement = wireFromRoute(nextRoute, wireDrag.id);
      if (!wireDrag.moved) { recordHistory(current); wireDrag.moved = true; }
      circuitRef.current = { ...current, wires: current.wires.map((item) => item.id === wireDrag.id ? { ...item, ...replacement } : item) };
      setCircuit(circuitRef.current); setSaved(false); setResults(null);
      return;
    }
    if (!dragState) return;
    const x = settings.snap ? roundGrid(at.x - dragState.dx) : at.x - dragState.dx;
    const y = settings.snap ? roundGrid(at.y - dragState.dy) : at.y - dragState.dy;
    const current = circuitRef.current;
    const next = moveComponentAndConnections(current, dragState.id, { x, y });
    if (next !== current) {
      if (!dragStateRef.current?.historyRecorded) {
        recordHistory(current);
        if (dragStateRef.current) dragStateRef.current.historyRecorded = true;
      }
      circuitRef.current = next; setCircuit(next); setSaved(false); setResults(null);
    }
  }
  function handleCanvasPointerDown(event) {
    if (event.button === 1 || spaceDownRef.current || activeTool === 'pan') {
      event.preventDefault();
      setPanState({ pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY });
      event.currentTarget.setPointerCapture?.(event.pointerId);
      return;
    }
    if (event.button !== 0 || activeTool !== 'select' || event.target.closest?.('.part, .wire-group, .element-popover')) return;
    event.preventDefault();
    const start = canvasPoint(event, false);
    setMarquee({ pointerId: event.pointerId, start, current: start });
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }
  function handlePointerUp(event) {
    if (panState?.pointerId === event.pointerId) {
      setPanState(null); suppressClickRef.current = true;
      window.setTimeout(() => { suppressClickRef.current = false; }, 120);
    }
    if (marquee?.pointerId === event.pointerId) {
      const end = canvasPoint(event, false);
      const left = Math.min(marquee.start.x, end.x); const right = Math.max(marquee.start.x, end.x);
      const top = Math.min(marquee.start.y, end.y); const bottom = Math.max(marquee.start.y, end.y);
      if (right - left > 4 || bottom - top > 4) {
        const parts = circuit.components.filter((part) => part.x >= left && part.x <= right && part.y >= top && part.y <= bottom).map((part) => part.id);
        const wires = circuit.wires.filter((wire) => wireRoute(wire).some((point, index, route) => {
          if (point.x >= left && point.x <= right && point.y >= top && point.y <= bottom) return true;
          if (!index) return false;
          const previous = route[index - 1];
          return Math.abs(point.y - previous.y) < 0.01
            ? point.y >= top && point.y <= bottom && Math.max(Math.min(point.x, previous.x), left) <= Math.min(Math.max(point.x, previous.x), right)
            : point.x >= left && point.x <= right && Math.max(Math.min(point.y, previous.y), top) <= Math.min(Math.max(point.y, previous.y), bottom);
        })).map((wire) => wire.id);
        setMultiSelectedIds(parts); setMultiSelectedWireIds(wires);
        setSelectedId(parts.length === 1 && wires.length === 0 ? parts[0] : null);
        setSelectedWireId(parts.length === 0 && wires.length === 1 ? wires[0] : null);
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 120);
      }
      setMarquee(null);
    }
    wireDragRef.current = null; dragStateRef.current = null; setDragState(null);
  }
  function handleCanvasWheel(event) {
    event.preventDefault();
    if (event.shiftKey && !event.ctrlKey && !event.metaKey) {
      const delta = event.deltaX || event.deltaY;
      setPan((current) => ({ ...current, x: current.x - delta * 1.15 }));
      return;
    }
    const nextZoom = Math.max(0.45, Math.min(2.5, zoom * Math.exp(-event.deltaY * 0.0012)));
    const world = canvasPoint(event, false);
    const viewX = 600 + pan.x + (world.x - 600) * zoom;
    const viewY = 350 + pan.y + (world.y - 350) * zoom;
    setZoom(nextZoom);
    setPan({ x: viewX - 600 - (world.x - 600) * nextZoom, y: viewY - 350 - (world.y - 350) * nextZoom });
  }
  function fitView() {
    if (!circuit.components.length && !circuit.wires.length) { setPan({ x: 0, y: 0 }); setZoom(1); return; }
    const xs = circuit.components.map((part) => part.x).concat(circuit.wires.flatMap((wire) => [wire.x1, wire.x2]));
    const ys = circuit.components.map((part) => part.y).concat(circuit.wires.flatMap((wire) => [wire.y1, wire.y2]));
    const minX = Math.min(...xs) - 65; const maxX = Math.max(...xs) + 65;
    const minY = Math.min(...ys) - 55; const maxY = Math.max(...ys) + 65;
    const width = Math.max(120, maxX - minX); const height = Math.max(120, maxY - minY);
    const nextZoom = Math.max(0.45, Math.min(2.5, 0.88 * Math.min(canvasView.width / width, canvasView.height / height)));
    const centerX = (minX + maxX) / 2; const centerY = (minY + maxY) / 2;
    setZoom(nextZoom); setPan({ x: (600 - centerX) * nextZoom, y: (350 - centerY) * nextZoom });
  }
  function dropComponent(event) {
    event.preventDefault();
    const type = event.dataTransfer.getData('text/component');
    const at = canvasPoint(event);
    if (type) addComponent(type, at, { oneShot: true });
  }
  function patchSelected(patch) {
    if (Object.hasOwn(patch, 'label') && selected) {
      const label = uniqueReferenceLabel(patch.label, selected.type, circuit.components, selected.id);
      const requestedLabel = String(patch.label || '').trim();
      if (requestedLabel && label !== requestedLabel) setToast(`Reference names must be unique. Renamed to ${label}.`);
      patch = { ...patch, label };
    }
    const changesPlacement = ['x', 'y', 'rotation'].some((key) => Object.hasOwn(patch, key));
    updateCircuit((current) => changesPlacement
      ? moveComponentAndConnections(current, selectedId, patch)
      : { ...current, components: current.components.map((part) => part.id === selectedId ? { ...part, ...patch } : part) });
  }
  function transformSelected(changeForPart) {
    const ids = [...new Set([...multiSelectedIds, ...(selectedId ? [selectedId] : [])])];
    if (!ids.length) return;
    updateCircuit((current) => ids.reduce((next, id) => {
      const part = next.components.find((item) => item.id === id);
      return part ? moveComponentAndConnections(next, id, changeForPart(part)) : next;
    }, current));
  }
  function rotateSelected() { transformSelected((part) => ({ rotation: ((part.rotation || 0) + 90) % 360 })); }
  function flipSelected(axis) { transformSelected((part) => ({ [axis]: !part[axis] })); }
  function toggleTool(tool) {
    setActiveTool(tool); setWireStart(null); setSelectedId(null); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); setHoveredNodeIndex(null);
    if (tool === 'meter') { setResultsTab('meter'); setShowResults(true); }
  }
  function copySelected() {
    const componentIds = new Set([...multiSelectedIds, ...(selectedId ? [selectedId] : [])]);
    const wireIds = new Set([...multiSelectedWireIds, ...(selectedWireId ? [selectedWireId] : [])]);
    const components = circuit.components.filter((part) => componentIds.has(part.id)).map((part) => ({ ...part }));
    const wires = circuit.wires.filter((wire) => wireIds.has(wire.id)).map((wire) => ({ ...wire, points: wire.points?.map((point) => ({ ...point })) }));
    if (!components.length && !wires.length) return;
    const points = components.map((part) => ({ x: part.x, y: part.y })).concat(wires.flatMap((wire) => wireRoute(wire)));
    const bounds = points.reduce((acc, point) => ({ minX: Math.min(acc.minX, point.x), maxX: Math.max(acc.maxX, point.x), minY: Math.min(acc.minY, point.y), maxY: Math.max(acc.maxY, point.y) }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
    setClipboardData({ components, wires, anchor: { x: roundGrid((bounds.minX + bounds.maxX) / 2), y: roundGrid((bounds.minY + bounds.maxY) / 2) } });
    setToast(`${components.length + wires.length} selected item${components.length + wires.length === 1 ? '' : 's'} copied.`);
  }
  function pastePart(at = null) {
    if (!clipboardData) return;
    const destination = at || { x: clipboardData.anchor.x + GRID_STEP * 2, y: clipboardData.anchor.y + GRID_STEP * 2 };
    const dx = destination.x - clipboardData.anchor.x; const dy = destination.y - clipboardData.anchor.y;
    const nextCounts = new Map();
    const clones = clipboardData.components.map((part) => {
      const count = circuit.components.filter((item) => item.type === part.type).length + (nextCounts.get(part.type) || 0) + 1;
      nextCounts.set(part.type, (nextCounts.get(part.type) || 0) + 1);
      return { ...part, id: makeId(part.type.toLowerCase()), label: part.type === 'GND' ? `GND${count > 1 ? count : ''}` : `${componentDesignator(part.type)}${count}`, x: part.x + dx, y: part.y + dy };
    });
    const wires = clipboardData.wires.map((wire) => ({
      ...wire, id: makeId('wire'), x1: wire.x1 + dx, y1: wire.y1 + dy, x2: wire.x2 + dx, y2: wire.y2 + dy,
      ...(wire.points ? { points: wire.points.map((point) => ({ x: point.x + dx, y: point.y + dy })) } : {})
    }));
    updateCircuit((current) => ({ ...current, components: [...current.components, ...clones], wires: [...current.wires, ...wires] }));
    setMultiSelectedIds(clones.map((part) => part.id)); setMultiSelectedWireIds(wires.map((wire) => wire.id));
    setSelectedId(clones.length === 1 ? clones[0].id : null); setSelectedWireId(wires.length === 1 && !clones.length ? wires[0].id : null); setActiveTool('select');
  }
  function duplicateSelected(at) {
    if (!selected) return;
    const count = circuit.components.filter((part) => part.type === selected.type).length + 1;
    const clone = { ...selected, id: makeId(selected.type.toLowerCase()), label: `${componentDesignator(selected.type)}${count}`, x: at?.x ?? selected.x + 80, y: at?.y ?? selected.y + 60 };
    updateCircuit({ ...circuit, components: [...circuit.components, clone] }); setSelectedId(clone.id); setActiveTool('select');
  }
  function handleCanvasContextMenu(event) {
    event.preventDefault();
    const target = event.target.closest?.('[data-component-id]');
    const componentId = target?.getAttribute('data-component-id');
    if (componentId) { setSelectedId(componentId); setSelectedWireId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); }
    const wireTarget = event.target.closest?.('[data-wire-id]');
    if (wireTarget) { setSelectedWireId(wireTarget.getAttribute('data-wire-id')); setSelectedId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); }
    const point = canvasPoint(event);
    setContextMenu({ x: Math.min(event.clientX, window.innerWidth - 310), y: Math.min(event.clientY, window.innerHeight - 420), point, submenuLeft: event.clientX > window.innerWidth - 530 });
    setContextSubmenu(''); setAppMenu('');
  }
  function runContextAction(action) {
    if (!contextMenu) return;
    const at = contextMenu.point;
    if (action === 'new') startNewCircuit();
    else if (action.startsWith('place:')) addComponent(action.slice(6), at, { oneShot: true });
    else if (action === 'wire') { setActiveTool('wire'); setWireStart(at); }
    else if (action === 'copy') copySelected();
    else if (action === 'cut') { copySelected(); removeSelected(); }
    else if (action === 'paste') pastePart(at);
    else if (action === 'duplicate') duplicateSelected(at);
    else if (action === 'delete') removeSelected();
    else if (action === 'rotate') rotateSelected();
    else if (action === 'flip-x') flipSelected('flipX');
    else if (action === 'flip-y') flipSelected('flipY');
    else if (action === 'undo') undoCircuit();
    else if (action === 'redo') redoCircuit();
    else if (action === 'grid') setSettings((current) => ({ ...current, grid: !current.grid }));
    else if (action === 'snap') setSettings((current) => ({ ...current, snap: !current.snap }));
    else if (action === 'settings') setShowSettings(true);
    else if (action === 'fit') fitView();
    else if (action === 'simulate') runSimulation();
    setContextMenu(null); setContextSubmenu('');
  }
  const showMeterProbes = activeTool === 'meter' || (showResults && resultsTab === 'meter');
  const canvasPart = (component) => <ComponentSymbol key={component.id} component={component} selected={selectedId === component.id || multiSelectedIds.includes(component.id)} showLabels={settings.showLabels} onSelect={handleSelectComponent} onDragStart={handleDragStart} result={resultById.get(component.id)} activeTool={activeTool} showMeterProbes={showMeterProbes} meterMode={meterMode} meterProbes={meterProbes} currentProbe={currentProbe} />;
  const marqueeRect = marquee ? { x: Math.min(marquee.start.x, marquee.current.x), y: Math.min(marquee.start.y, marquee.current.y), width: Math.abs(marquee.current.x - marquee.start.x), height: Math.abs(marquee.current.y - marquee.start.y) } : null;
  const popPosition = selected && canvasRef.current && canvasSize.width ? (() => {
    const point = svgRef.current.createSVGPoint();
    point.x = 600 + pan.x + (selected.x - 600) * zoom;
    point.y = 350 + pan.y + (selected.y - 350) * zoom;
    const screen = point.matrixTransform(svgRef.current.getScreenCTM());
    const bounds = canvasRef.current.getBoundingClientRect();
    return { left: `${(screen.x - bounds.left) / bounds.width * 100}%`, top: `${(screen.y - bounds.top) / bounds.height * 100}%` };
  })() : {};
  const resolveProbeAnchor = (probe) => {
    if (!probe) return null;
    if (probe.wireId) {
      const wire = circuit.wires.find((item) => item.id === probe.wireId);
      if (!wire) return null;
      if (probe.point) {
        const hit = nearestWirePoint(wire, probe.point);
        if (hit) return { x: hit.x, y: hit.y };
      }
      const route = wireRoute(wire);
      return route[Math.floor(route.length / 2)] || { x: (wire.x1 + wire.x2) / 2, y: (wire.y1 + wire.y2) / 2 };
    }
    const part = circuit.components.find((item) => item.id === probe.componentId);
    if (!part) return null;
    if (probe.kind === 'component' || !Number.isInteger(probe.pinIndex)) return { x: part.x, y: part.y };
    return componentPins(part)[probe.pinIndex] || null;
  };
  const meterProbeLabel = (probe) => {
    if (!probe) return 'Not connected';
    if (probe.wireId) return `Wire ${probe.wireId.slice(-5)}`;
    const part = circuit.components.find((item) => item.id === probe.componentId);
    if (!part) return 'Missing element';
    if (probe.kind === 'component' || !Number.isInteger(probe.pinIndex)) return `${part.label} · branch`;
    return `${part.label} · pin ${probe.pinIndex + 1}`;
  };
  const meterModeLabel = meterMode === 'current'
    ? `LIVE ${analysis.toUpperCase()} CURRENT`
    : meterMode === 'resistance'
      ? 'EQUIVALENT RESISTANCE'
      : `LIVE ${analysis.toUpperCase()} VOLTAGE`;
  const meterReadoutDisplay = meterReadout?.value !== undefined
    ? formatValue(meterReadout.value, meterReadout.unit)
    : meterReadout?.error
      ? (meterReadout.error.includes('Parallel') ? '—' : 'OL')
      : '— — —';
  const meterReadoutSub = meterReadout?.error || (meterMode === 'current'
    ? (!currentProbe ? 'Click a wire, pin, or component to measure current.' : analysis === 'ac' ? 'RMS branch current · updates live' : (meterReadout?.directionLabel || 'Branch current · updates live'))
    : meterMode === 'resistance'
      ? (meterProbes.length < 2 ? 'Choose two nodes to measure equivalent resistance.' : 'DC equivalent resistance (sources zeroed)')
      : (meterProbes.length < 2 ? 'Choose a positive node, then a negative node.' : analysis === 'ac' ? `RMS magnitude · phase ${formatValue(meterReadout?.phase ?? 0, '°')}` : 'Differential voltage (V+ − V−) · updates live'));
  const probeScale = 1 / Math.max(0.6, Math.min(1.6, zoom));
  const meterModePicker = (compact = false) => <div className="meter-mode-picker" role="group" aria-label="Multimeter mode">
    {[['voltage', 'V', 'V · Volts'], ['current', 'A', 'A · Amps'], ['resistance', 'Ω', 'Ω · Ohms']].map(([mode, shortLabel, longLabel]) => <button key={mode} title={longLabel} className={meterMode === mode ? 'selected' : ''} onClick={() => switchMeterMode(mode)}>{compact ? shortLabel : longLabel}</button>)}
  </div>;
  const meterProbeListView = meterMode === 'current'
    ? <div className="meter-probe-list"><div><i className="probe-dot current" /><span>AMP</span><strong>{meterProbeLabel(currentProbe)}</strong></div></div>
    : <div className="meter-probe-list"><div><i className="probe-dot positive" /><span>RED</span><strong>{meterProbeLabel(meterProbes[0])}</strong></div><div><i className="probe-dot negative" /><span>BLK</span><strong>{meterProbeLabel(meterProbes[1])}</strong></div></div>;
  const hoveredNodeFlows = hoveredNode && results ? results.terminalNodes
    .filter((terminal) => terminal.nodeIndex === hoveredNode.index && circuit.components.find((part) => part.id === terminal.componentId)?.type !== 'GND')
    .map((terminal) => {
      const component = circuit.components.find((part) => part.id === terminal.componentId);
      const electrical = resultById.get(terminal.componentId);
      const [real = 0, imaginary = 0] = electrical?.terminalCurrents?.[terminal.pinIndex] || [terminal.pinIndex === 0 ? electrical?.currentReal || 0 : -(electrical?.currentReal || 0), terminal.pinIndex === 0 ? electrical?.currentImaginary || 0 : -(electrical?.currentImaginary || 0)];
      return { label: `${component?.label || terminal.componentId} · pin ${terminal.pinIndex + 1}`, current: formatValue(Math.hypot(real, imaginary), 'A'), direction: real >= 0 ? 'Leaving' : 'Entering', real };
    }) : [];
  const filteredTypes = Object.keys(TYPES).filter((type) => TYPES[type].name.toLowerCase().includes(search.toLowerCase()) || type.toLowerCase().includes(search.toLowerCase()));

  return <div className="app-shell">
    <header className="topbar">
      <div className="brand-lockup"><div className="brand-mark"><span /><span /><span /></div><span className="brand-name">circuit<span>maker</span></span><span className="brand-divider" /><span className="workspace-tag">WORKSPACE</span></div>
      <div className="project-header"><div className="project-combo">{workspaceNameEditing ? <input className="project-name-input" value={workspaceNameDraft} onChange={(event) => setWorkspaceNameDraft(event.target.value)} onBlur={commitWorkspaceRename} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); } if (event.key === 'Escape') { setWorkspaceNameDraft(projectName); setWorkspaceNameEditing(false); } }} autoFocus aria-label="Rename circuit" /> : <button className="project-name-button" onClick={beginWorkspaceRename} title="Click to rename this circuit"><span className="project-name">{projectName}</span></button>}<button className="project-load-button" onClick={openProjects} title="Load a circuit" aria-label="Load a circuit"><Icon name="chevron" size={15} /></button></div><span className={`save-state ${saved ? 'saved' : ''}`}><i />{saved ? 'All changes saved' : 'Unsaved changes'}</span></div>
      <div className="top-actions"><button className="button button-quiet" onClick={openProjects}><Icon name="folder" size={16} /> Open</button><button className="button button-quiet" onClick={() => saveProject()} title={user ? 'Save to your Google account' : 'Sign in with Google to save'}><Icon name="save" size={16} /> Save</button><button className="button button-quiet share-button" onClick={copyShareLink} disabled={!isSharedView && (!user || !projectId)} title={isSharedView || (user && projectId) ? 'Copy share link' : 'Save to your Google account before sharing'}><Icon name="link" size={15} /> Share</button><span className="top-divider" /><button className="icon-button" title="Settings" onClick={() => setShowSettings(true)}><Icon name="settings" /></button>{user ? <button className="profile-button" title={`${user.email} · Sign out`} onClick={async () => { await fetch('/api/auth/logout', { method: 'POST' }); logCmEvent('sign_out'); setUser(null); setMcpEnabled(false); setMcpCanGenerate(false); setGeneratedMcpToken(''); setToast('Signed out.'); }}><img src={user.picture} alt="" /><span>{user.name?.split(' ')[0]}</span></button> : <a className="button button-google" href={`/api/auth/google?next=${encodeURIComponent(isSharedView ? window.location.pathname : '/')}`}><span className="google-g">G</span> Sign in</a>}</div>
    </header>
    <nav className="menubar" aria-label="Application menus">
      <div className="menubar-brand"><span className="menubar-spark">✳</span> Workbench</div>
      <div className="menubar-groups">
        <div className="menu-anchor"><button className={`menu-tab ${appMenu === 'file' ? 'open' : ''}`} onClick={() => { setAppMenu(appMenu === 'file' ? '' : 'file'); setAppSubmenu(''); }}>File</button>{appMenu === 'file' && <div className="windows-menu app-dropdown">
          <button className="menu-row" onClick={startNewCircuit}><span className="menu-icon"><Icon name="plus" size={15} /></span><span>New circuit</span><kbd>Ctrl+N</kbd></button>
          <button className="menu-row" onClick={() => { openProjects(); setAppMenu(''); }}><span className="menu-icon"><Icon name="folder" size={15} /></span><span>Open…</span><kbd>Ctrl+O</kbd></button>
          <button className="menu-row" onClick={() => { saveProject(); setAppMenu(''); }}><span className="menu-icon"><Icon name="save" size={15} /></span><span>Save</span><kbd>Ctrl+S</kbd></button>
          <button className="menu-row" onClick={() => { saveProject({ asNew: true }); setAppMenu(''); }}><span className="menu-icon"><Icon name="copy" size={15} /></span><span>Save as…</span></button>
          <button className="menu-row" disabled={!isSharedView && (!user || !projectId)} onClick={() => { copyShareLink(); setAppMenu(''); }}><span className="menu-icon"><Icon name="link" size={15} /></span><span>Copy share link</span></button>
          <div className="menu-divider" />
          <div className="menu-sub-anchor" onMouseEnter={() => setAppSubmenu('examples')}><button className="menu-row" onClick={() => setAppSubmenu('examples')}><span className="menu-icon"><Icon name="grid" size={15} /></span><span>Examples</span><span className="menu-arrow">›</span></button>{appSubmenu === 'examples' && <div className="windows-menu menu-submenu">{EXAMPLES.map((example) => <button key={example.id} className="menu-row" onClick={() => openExample(example)}><span className="menu-icon example-dot">◈</span><span>{example.name}</span><small>{example.analysis.toUpperCase()}</small></button>)}</div>}</div>
          <div className="menu-sub-anchor" onMouseEnter={() => setAppSubmenu('recent')}><button className="menu-row" onClick={() => setAppSubmenu('recent')}><span className="menu-icon"><Icon name="folder" size={15} /></span><span>Recent circuits</span><span className="menu-arrow">›</span></button>{appSubmenu === 'recent' && <div className="windows-menu menu-submenu">{recentCircuits.length ? recentCircuits.slice(0, 6).map((recent) => <button key={recent.id} className="menu-row" onClick={() => openProject(recent.id)}><span className="menu-icon"><Icon name="bolt" size={14} /></span><span>{recent.name}</span><small>{new Date(recent.updatedAt).toLocaleDateString()}</small></button>) : <div className="menu-empty">No recent circuits yet</div>}</div>}</div>
          <div className="menu-divider" />
          <button className="menu-row" onClick={exportCircuit}><span className="menu-icon"><Icon name="save" size={15} /></span><span>Export JSON…</span></button>
        </div>}</div>
        <div className="menu-anchor"><button className={`menu-tab ${appMenu === 'edit' ? 'open' : ''}`} onClick={() => setAppMenu(appMenu === 'edit' ? '' : 'edit')}>Edit</button>{appMenu === 'edit' && <div className="windows-menu app-dropdown">
          <button className="menu-row" disabled={!editHistory.past.length} onClick={undoCircuit}><span className="menu-icon"><Icon name="undo" size={15} /></span><span>Undo</span><kbd>Ctrl+Z</kbd></button>
          <button className="menu-row" disabled={!editHistory.future.length} onClick={redoCircuit}><span className="menu-icon"><Icon name="redo" size={15} /></span><span>Redo</span><kbd>Ctrl+Shift+Z</kbd></button>
          <div className="menu-divider" />
          <button className="menu-row" disabled={!selected && !selectedWireId && !multiSelectedIds.length && !multiSelectedWireIds.length} onClick={copySelected}><span className="menu-icon"><Icon name="copy" size={15} /></span><span>Copy</span><kbd>Ctrl+C</kbd></button>
          <button className="menu-row" disabled={!selected && !selectedWireId && !multiSelectedIds.length && !multiSelectedWireIds.length} onClick={() => { copySelected(); removeSelected(); }}><span className="menu-icon"><Icon name="scissors" size={15} /></span><span>Cut</span><kbd>Ctrl+X</kbd></button>
          <button className="menu-row" disabled={!clipboardData} onClick={() => pastePart()}><span className="menu-icon"><Icon name="copy" size={15} /></span><span>Paste</span><kbd>Ctrl+V</kbd></button>
          <button className="menu-row" disabled={!selected} onClick={() => duplicateSelected()}><span className="menu-icon"><Icon name="plus" size={15} /></span><span>Duplicate</span><kbd>Ctrl+D</kbd></button>
          <div className="menu-divider" /><button className="menu-row menu-destructive" disabled={!selected && !selectedWireId && !multiSelectedIds.length && !multiSelectedWireIds.length} onClick={removeSelected}><span className="menu-icon"><Icon name="trash" size={15} /></span><span>Delete</span><kbd>Del</kbd></button>
        </div>}</div>
        <div className="menu-anchor"><button className={`menu-tab ${appMenu === 'view' ? 'open' : ''}`} onClick={() => setAppMenu(appMenu === 'view' ? '' : 'view')}>View</button>{appMenu === 'view' && <div className="windows-menu app-dropdown">
          <button className="menu-row" onClick={() => setSettings((current) => ({ ...current, grid: !current.grid }))}><span className="menu-icon"><Icon name="grid" size={15} /></span><span>Grid</span><span className={`menu-check ${settings.grid ? 'checked' : ''}`}>✓</span></button>
          <button className="menu-row" onClick={() => setSettings((current) => ({ ...current, snap: !current.snap }))}><span className="menu-icon"><Icon name="bolt" size={15} /></span><span>Snap to grid</span><span className={`menu-check ${settings.snap ? 'checked' : ''}`}>✓</span></button>
          <button className="menu-row" onClick={() => setSettings((current) => ({ ...current, showLabels: !current.showLabels }))}><span className="menu-icon"><span className="menu-text-icon">T</span></span><span>Component labels</span><span className={`menu-check ${settings.showLabels ? 'checked' : ''}`}>✓</span></button>
          <div className="menu-divider" /><button className="menu-row" onClick={() => setZoom((current) => Math.min(2.5, current * 1.15))}><span className="menu-icon">＋</span><span>Zoom in</span><kbd>Ctrl++</kbd></button>
          <button className="menu-row" onClick={() => setZoom((current) => Math.max(0.45, current / 1.15))}><span className="menu-icon">−</span><span>Zoom out</span><kbd>Ctrl+−</kbd></button>
          <button className="menu-row" onClick={fitView}><span className="menu-icon">⌗</span><span>Fit to view</span><kbd>F</kbd></button>
          <button className="menu-row" onClick={() => setShowResults((current) => !current)}><span className="menu-icon"><Icon name="bolt" size={15} /></span><span>Analysis results</span><span className={`menu-check ${showResults ? 'checked' : ''}`}>✓</span></button>
          <div className="menu-divider" /><button className="menu-row" onClick={() => { setShowSettings(true); setAppMenu(''); }}><span className="menu-icon"><Icon name="settings" size={15} /></span><span>Settings</span></button>
        </div>}</div>
        <div className="menu-anchor"><button className={`menu-tab ${appMenu === 'help' ? 'open' : ''}`} onClick={() => setAppMenu(appMenu === 'help' ? '' : 'help')}>Help</button>{appMenu === 'help' && <div className="windows-menu app-dropdown"><div className="menu-help"><strong>Canvas controls</strong><span><kbd>R</kbd> rotate selected · place resistor otherwise</span><span><kbd>W</kbd> wire</span><span><kbd>H</kbd> pan tool</span><span><kbd>Esc</kbd> select tool</span><span>Wheel zooms · middle drag pans</span><span><kbd>Space</kbd> + drag pans</span></div><button className="menu-row" onClick={() => { setShowSettings(true); setAppMenu(''); }}><span className="menu-icon"><Icon name="settings" size={15} /></span><span>Workbench settings</span></button></div>}</div>
      </div>
      <div className="menubar-trailing"><span className="online-dot" /> Autosave off</div>
    </nav>
    <div className={`workspace-layout ${libraryOpen ? 'library-open' : 'library-closed'} ${showResults ? 'analysis-visible' : ''}`}>
      <aside className="tool-rail">
        <div className="rail-section"><button className={`rail-tool ${activeTool === 'select' ? 'active' : ''}`} title="Select (S)" onClick={() => toggleTool('select')}><Icon name="cursor" /><span>Select</span><kbd>S</kbd></button><button className={`rail-tool ${activeTool === 'pan' ? 'active' : ''}`} title="Pan (H)" onClick={() => toggleTool('pan')}><Icon name="hand" /><span>Pan</span><kbd>H</kbd></button><button className={`rail-tool ${activeTool === 'wire' ? 'active' : ''}`} title="Wire (W)" onClick={() => toggleTool('wire')}><Icon name="wire" /><span>Wire</span><kbd>W</kbd></button><button className={`rail-tool ${activeTool === 'inspect' ? 'active' : ''}`} title="Inspect nodes" onClick={() => toggleTool('inspect')}><Icon name="inspect" /><span>Inspect</span></button></div>
        <div className="rail-rule" /><div className="rail-section"><button className={`rail-tool ${activeTool === 'meter' ? 'active' : ''}`} title="Multimeter (V / A / Ω)" onClick={() => toggleTool('meter')}><Icon name="meter" /><span>Meter</span></button></div>
        <div className="rail-rule" /><div className="rail-section"><div className="rail-caption">PLACE</div>{['R', 'V', 'I', 'C', 'L', 'GND'].map((type) => <button key={type} className={`rail-tool ${activeTool === type ? 'active' : ''}`} title={`${TYPES[type].name} (${type === 'GND' ? 'G' : type})`} onClick={() => toggleTool(type)}><span className={`rail-symbol rail-${type.toLowerCase()}`}>{TYPES[type].mark}</span><span>{TYPES[type].name.split(' ')[0]}</span><kbd>{type === 'GND' ? 'G' : type}</kbd></button>)}</div>
        <div className="rail-spacer" /><div className="rail-bottom"><button className="rail-tool" title="Settings" onClick={() => setShowSettings(true)}><Icon name="settings" /><span>Settings</span></button><div className="avatar-mini">{user?.name?.slice(0, 1) || 'M'}</div></div>
      </aside>
      <aside className={`library-panel ${libraryOpen ? '' : 'collapsed'}`}>
        <div className="library-head"><div><p className="eyebrow">DESIGN</p><h1>Components</h1></div><button className="icon-button subtle" title="Collapse library" onClick={() => setLibraryOpen(false)}><span className="collapse-chevron">‹</span></button></div>
        <label className="search-box"><Icon name="search" size={15} /><input ref={searchInputRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a component" /><kbd>/</kbd></label>
        <div className="component-list">{COMPONENT_GROUPS.map((group) => {
          const groupTypes = filteredTypes.filter((type) => TYPES[type].group === group);
          if (!groupTypes.length) return null;
          return <section className="component-section" key={group}><div className="library-group-title"><span>{group.toUpperCase()}</span><span className="count">{groupTypes.length}</span></div>{groupTypes.map((type) => <button key={type} title={`${TYPES[type].name}${TYPES[type].shortcut ? ` · ${TYPES[type].shortcut}` : ''}`} className={`component-card ${activeTool === type ? 'chosen' : ''}`} draggable onDragStart={(event) => beginComponentDrag(event, type)} onClick={() => toggleTool(type)}><span className={`component-icon icon-${type.toLowerCase()}`}><svg viewBox="0 0 92 92" aria-hidden="true"><ComponentSymbol component={{ id: `preview-${type}`, type, label: '', value: TYPES[type].value, x: 46, y: 46, rotation: 0 }} showLabels={false} interactive={false} /></svg></span><span className="component-card-copy"><strong>{TYPES[type].name}</strong><small>{TYPES[type].description}</small></span>{TYPES[type].shortcut && <kbd>{TYPES[type].shortcut}</kbd>}</button>)}</section>;
        })}</div>
        <div className="library-tip"><span className="tip-spark">✳</span><div><strong>Quick placement</strong><p>Press a key, then click the canvas. Drag a part directly onto the workbench.</p></div></div>
        <div className="library-footer"><span className="online-dot" /> Local workspace <span className="footer-version">v1.0</span></div>
      </aside>
      <main className="workbench-column" ref={workbenchColumnRef} style={{ '--results-h': `${resultsHeight}px` }}>
        <div className="canvas-toolbar"><div className="canvas-breadcrumb"><button className="library-reopen" title="Show components" aria-label="Show components" onClick={() => setLibraryOpen(true)}><Icon name="grid" size={15} /></button><span className="breadcrumb-muted">SCHEMATIC</span><span className="breadcrumb-slash">/</span><span>MAIN CIRCUIT</span><span className={`draft-chip ${isSharedView ? 'shared-chip' : ''}`}>{isSharedView ? 'SHARED' : 'DRAFT'}</span></div><div className="canvas-toolbar-actions"><button className={`small-tool ${settings.grid ? 'tool-on' : ''}`} title="Toggle grid" onClick={() => setSettings((current) => ({ ...current, grid: !current.grid }))}><Icon name="grid" size={15} /><span>Grid</span></button><button className="small-tool" title="Undo (Ctrl+Z)" disabled={!editHistory.past.length} onClick={undoCircuit}><Icon name="undo" size={15} /></button><button className="small-tool" title="Redo (Ctrl+Shift+Z)" disabled={!editHistory.future.length} onClick={redoCircuit}><Icon name="redo" size={15} /></button>{(selected || multiSelectedIds.length > 0) && <><span className="toolbar-separator" /><button className="small-tool" title="Rotate 90° (R)" onClick={rotateSelected}><Icon name="rotate" size={15} /></button><button className="small-tool" title="Flip horizontally" onClick={() => flipSelected('flipX')}><Icon name="flipH" size={15} /></button><button className="small-tool" title="Flip vertically" onClick={() => flipSelected('flipY')}><Icon name="flipV" size={15} /></button></>}<span className="toolbar-separator" />{(analysis === 'ac' || analysis === 'tran') && <label className="frequency-input" title="Source frequency (AC sine / CLK rate)"><input type="number" min="0.01" value={frequency} onChange={(event) => setFrequency(Number(event.target.value))} /><span>Hz</span></label>}{analysis === 'tran' && <><label className="frequency-input" title="Stop time in seconds"><input type="number" min="0.000001" step="0.000001" value={tstop} onChange={(event) => setTstop(Number(event.target.value))} /><span>stop (s)</span></label><label className="frequency-input" title="Step in seconds; 0 = automatic"><input type="number" min="0" step="0.000001" value={tstep} onChange={(event) => setTstep(Number(event.target.value))} /><span>step (s)</span></label></>}<div className="analysis-select"><button className={analysis === 'dc' ? 'selected' : ''} onClick={() => setAnalysis('dc')}>DC</button><button className={analysis === 'ac' ? 'selected' : ''} onClick={() => setAnalysis('ac')}>AC</button><button className={analysis === 'tran' ? 'selected' : ''} onClick={() => setAnalysis('tran')} title="Transient time-domain analysis">TRAN</button></div><button className="button button-run" onClick={runSimulation} disabled={busy}><Icon name="play" size={15} />{busy ? 'Running…' : 'Run analysis'}<kbd>↵</kbd></button></div></div>
        <section className="canvas-shell" ref={canvasRef}>
          <div className="canvas-coordinate coordinate-top">X 00.00</div><div className="canvas-coordinate coordinate-side">Y 00.00</div>
          <svg ref={svgRef} className={`schematic-canvas ${activeTool === 'wire' ? 'wire-cursor' : activeTool === 'pan' || panState ? 'pan-cursor' : activeTool === 'inspect' ? 'inspect-cursor' : activeTool === 'meter' ? `meter-cursor ${meterMode === 'current' ? 'meter-current-mode' : 'meter-probes-mode'}` : TYPES[activeTool] ? 'place-cursor' : ''}`} viewBox={`${canvasView.minX} ${canvasView.minY} ${canvasView.width} ${canvasView.height}`} preserveAspectRatio="none" onClick={handleCanvasClick} onPointerDown={handleCanvasPointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerLeave={() => { if (!dragState && !panState && !marquee && !wireDragRef.current) setPointer(null); setHoveredNodeIndex(null); }} onContextMenu={handleCanvasContextMenu} onDragOver={(event) => event.preventDefault()} onDrop={dropComponent}>
            <defs><pattern id="dot-grid" width={GRID_STEP} height={GRID_STEP} patternUnits="userSpaceOnUse"><circle cx="0" cy="0" r="1.1" fill="currentColor" /></pattern><filter id="wire-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter></defs>
            <g transform={`translate(${600 + pan.x} ${350 + pan.y}) scale(${zoom}) translate(-600 -350)`}>
              {settings.grid && <rect x={600 + (canvasView.minX - 600 - pan.x) / zoom - 120} y={350 + (canvasView.minY - 350 - pan.y) / zoom - 120} width={canvasView.width / zoom + 240} height={canvasView.height / zoom + 240} fill="url(#dot-grid)" className="grid-pattern" />}
              {circuit.wires.map((wire) => <g key={wire.id} data-wire-id={wire.id} className={`wire-group ${selectedWireId === wire.id || multiSelectedWireIds.includes(wire.id) ? 'wire-selected' : ''}`} onPointerDown={(event) => handleWireDragStart(event, wire)} onDoubleClick={(event) => splitWireAt(wire.id, event)} onClick={(event) => { event.stopPropagation(); if (activeTool === 'wire') { const point = nearestWirePoint(wire, canvasPoint(event)); if (point && point.distance < 30) connectWirePoint(point); } else if (activeTool === 'meter') { const clickAt = canvasPoint(event, false); const hit = nearestWirePoint(wire, clickAt); const point = hit ? { x: hit.x, y: hit.y } : { x: (wire.x1 + wire.x2) / 2, y: (wire.y1 + wire.y2) / 2 }; if (meterMode === 'current') addCurrentProbe({ kind: 'wire', wireId: wire.id, point }); else addMeterProbe({ kind: 'wire', wireId: wire.id, point }); } else if (activeTool !== 'inspect') { setSelectedWireId(wire.id); setSelectedId(null); setMultiSelectedIds([]); setMultiSelectedWireIds([]); } }}><path className="wire-hit" d={wirePath(wire)} /><path className="wire-line" d={wirePath(wire)} /></g>)}
              {wireJunctions(circuit.wires).map((point) => <circle key={`j-${point.x}-${point.y}`} className="junction-dot" cx={point.x} cy={point.y} r="3.5" />)}
              {wireStart && pointer && <path className="wire-preview" d={wirePath({ x1: wireStart.x, y1: wireStart.y, x2: pointer.x, y2: pointer.y, points: smartOrthogonalWirePoints(wireStart, pointer, circuit.components, circuit.wires) })} />}
              {activeTool === 'inspect' && results?.terminalNodes.map((terminal) => <circle key={`inspect-${terminal.componentId}-${terminal.pinIndex}`} className="inspector-node-marker" cx={terminal.x} cy={terminal.y} r="8" />)}
              {circuit.components.map(canvasPart)}
              {showMeterProbes && meterMode !== 'current' && meterProbes.map((probe, idx) => {
                const pos = resolveProbeAnchor(probe);
                if (!pos) return null;
                const isPos = idx === 0;
                const dir = isPos ? -1 : 1;
                return <g key={`probe-${idx}`} className={`canvas-probe ${isPos ? 'positive' : 'negative'}`} transform={`translate(${pos.x} ${pos.y}) scale(${probeScale})`}>
                  <circle className="probe-halo" cx="0" cy="0" r="11" />
                  <circle className="probe-ring" cx="0" cy="0" r="5.5" />
                  <circle className="probe-tip-dot" cx="0" cy="0" r="2.3" />
                  <line className="probe-needle" x1="0" y1="0" x2={dir * 9} y2="-13" />
                  <line className="probe-handle" x1={dir * 9} y1="-13" x2={dir * 17} y2="-25" />
                  <rect className="probe-badge" x={isPos ? -46 : 4} y="-43" width="42" height="17" rx="4" />
                  <text className="probe-badge-text" x={isPos ? -25 : 25} y="-31.5" textAnchor="middle">{isPos ? '+ RED' : '− BLK'}</text>
                </g>;
              })}
              {showMeterProbes && meterMode === 'current' && (() => {
                const pos = resolveProbeAnchor(currentProbe);
                if (!pos) return null;
                const anchor = meterReadout?.point || pos;
                const hasFlow = meterReadout?.from && meterReadout?.to && (meterReadout?.value || 0) > 1e-12;
                const flowAngle = hasFlow ? Math.atan2(meterReadout.to.y - meterReadout.from.y, meterReadout.to.x - meterReadout.from.x) * 180 / Math.PI : 0;
                const badgeText = meterReadout?.value !== undefined ? `I ${formatValue(meterReadout.value, 'A')}` : meterReadout?.error ? 'I · —' : 'I PROBE';
                const badgeWidth = Math.max(58, badgeText.length * 6.2 + 14);
                return <g className="canvas-probe current" transform={`translate(${anchor.x} ${anchor.y}) scale(${probeScale})`}>
                  <circle className="probe-halo" cx="0" cy="0" r="14" />
                  <circle className="probe-clamp-ring" cx="0" cy="0" r="9.5" />
                  {hasFlow && <g transform={`rotate(${flowAngle})`}><path className="probe-flow-arrow" d="M-9 0H8M3-4.5 8.5 0 3 4.5" /></g>}
                  <line className="probe-handle" x1="0" y1="-9.5" x2="0" y2="-20" />
                  <rect className="probe-badge" x={-badgeWidth / 2} y="-37" width={badgeWidth} height="17" rx="4" />
                  <text className="probe-badge-text" x="0" y="-25.5" textAnchor="middle">{badgeText}</text>
                </g>;
              })()}
              {wireStart && <circle cx={wireStart.x} cy={wireStart.y} r="7" className="wire-anchor" />}
              {marqueeRect && <rect className="selection-marquee" x={marqueeRect.x} y={marqueeRect.y} width={marqueeRect.width} height={marqueeRect.height} />}
            </g>
          </svg>
          {selected && <div className="element-popover" style={popPosition} onPointerDown={(event) => event.stopPropagation()}><div className="popover-kicker"><span className={`popover-mark mark-${selected.type.toLowerCase()}`}>{TYPES[selected.type].mark}</span><span>{TYPES[selected.type].name}</span><button className="popover-close" onClick={() => setSelectedId(null)}><Icon name="close" size={13} /></button></div><div className="popover-fields">{selected.type === 'GND' ? <label><span>REFERENCE</span><input value="0 V" readOnly /><em>REF</em></label> : ['SW', 'BTN'].includes(selected.type) ? <label><span>STATE</span><button className={`switch-value ${Number(selected.value) > 0.5 ? 'closed' : ''}`} onClick={() => patchSelected({ value: Number(selected.value) > 0.5 ? 0 : 1 })}>{Number(selected.value) > 0.5 ? 'Closed' : 'Open'}</button></label> : TYPES[selected.type].unit ? <label><span>{DEPENDENT_SOURCE_TYPES.includes(selected.type) ? 'GAIN' : 'VALUE'}</span><input type="number" value={selected.value} onChange={(event) => patchSelected({ value: Number(event.target.value) })} /><em>{TYPES[selected.type].unit}</em></label> : null}<label className="popover-label"><span>LABEL</span><input value={selected.label} onChange={(event) => patchSelected({ label: event.target.value })} /></label></div></div>}
          {activeTool !== 'select' && <div className="tool-hint"><kbd>ESC</kbd><span>{activeTool === 'wire' ? wireStart ? 'Choose next node · Esc to finish' : 'Choose wire start point' : activeTool === 'pan' ? 'Drag to pan · wheel to zoom' : activeTool === 'inspect' ? 'Hover a terminal or wire to inspect its node' : activeTool === 'meter' ? (meterMode === 'current' ? 'Click a wire, pin, or component to clamp current' : `Click a pin or wire to place ${meterProbes.length === 1 ? 'black (−)' : 'red (+)'} probe`) : `Click to place ${TYPES[activeTool]?.name}`}</span></div>}
          <div className="canvas-status"><span className="status-crosshair">⌖</span><span>{pointer ? `${Math.round(pointer.x)}, ${Math.round(pointer.y)}` : 'Ready'}</span><span className="status-divider" /><span>{settings.snap ? 'Snap 20' : 'Snap off'}</span><span className="status-divider" /><span>Wheel zoom · middle drag pan</span></div>
          <div className="zoom-control"><button title="Zoom out" onClick={() => setZoom((value) => Math.max(0.45, Number((value - 0.1).toFixed(2))))}>−</button><button title="Fit canvas" className="zoom-readout" onClick={fitView}>{Math.round(zoom * 100)}%</button><button title="Zoom in" onClick={() => setZoom((value) => Math.min(2.5, Number((value + 0.1).toFixed(2))))}>+</button></div>
          {circuit.components.length === 0 && <div className="empty-canvas"><span className="empty-spark">✳</span><h2>Start with a component</h2><p>Choose a part from the library, then click anywhere to place it.</p><button className="button button-run" onClick={() => { setActiveTool('V'); }}>Add a voltage source</button></div>}
        </section>
        {showResults && <div className="results-resize" onPointerDown={startResultsResize} title="Drag to resize the analysis panel" />}
        {showResults && <section className={`results-panel ${results ? 'has-results' : ''}`} style={{ '--results-h': `${resultsHeight}px`, '--results-min-h': `${minResultsHeightForViewport()}px` }}>
          <div className="results-header"><div className="results-heading"><span className="results-icon"><Icon name="bolt" size={15} /></span><div><strong>Analysis workspace</strong><small>{results ? `${results.analysis.toUpperCase()} solution · ${results.components.length} components · ${results.nodes.length} nodes` : 'Run analysis for operating values and circuit equations.'}</small></div></div><div className="results-header-actions">{results && <span className="result-count"><span className="online-dot" /> SOLVED</span>}<button className="icon-button subtle" onClick={() => setShowResults(false)} title="Hide results"><Icon name="close" size={16} /></button></div></div>
          <div className="results-tabbar" role="tablist" aria-label="Analysis views">{[['components', 'Components'], ['nodes', 'Nodes'], ...(results?.analysis === 'tran' ? [['time', 'Time domain']] : []), ['equations', 'Equations'], ...(results?.superposition?.applicable ? [['superposition', 'Superposition']] : []), ['meter', 'Multimeter']].map(([tab, label]) => <button key={tab} role="tab" aria-selected={resultsTab === tab} className={resultsTab === tab ? 'selected' : ''} onClick={() => setResultsTab(tab)}>{label}{tab === 'components' && results ? <small>{results.components.length}</small> : tab === 'nodes' && results ? <small>{results.nodes.length}</small> : tab === 'time' && results ? <small>{results.points}</small> : tab === 'superposition' && results?.superposition?.sources ? <small>{results.superposition.sources.length}</small> : null}</button>)}</div>
          <div className="results-content">
            {resultsTab === 'components' && (results ? <div className="results-table-wrap"><table className="results-table"><thead><tr><th>REFERENCE</th><th>TYPE</th><th>VALUE / SETTING</th><th>VOLTAGE</th><th>CURRENT</th><th>ACTIVE POWER</th>{results.analysis === 'ac' && <th>PHASE</th>}</tr></thead><tbody>{results.components.map((item) => { const part = circuit.components.find((component) => component.id === item.id); return <tr key={item.id} onClick={() => { setSelectedId(item.id); setActiveTool('select'); }}><td><span className="table-dot" />{part?.label || item.id}</td><td>{TYPES[part?.type]?.name || part?.type}</td><td className="mono">{part ? componentNominalValue(part) : '—'}</td><td className="mono">{formatValue(item.voltage, 'V')}</td><td className="mono">{formatValue(item.current, 'A')}</td><td className="mono">{formatValue(item.activePower || 0, 'W')}{results.analysis === 'ac' && Math.abs(item.reactivePower || 0) > 1e-10 ? ` · Q ${formatValue(item.reactivePower, 'var')}` : ''}</td>{results.analysis === 'ac' && <td className="mono">{formatValue(item.phase, '°')}</td>}</tr>; })}</tbody></table></div> : <div className="results-empty"><span className="empty-wave">∿</span><span>Component values appear here after you run an analysis.</span><button onClick={runSimulation}><Icon name="play" size={13} /> Run now</button></div>)}
            {resultsTab === 'nodes' && (results ? <div className="results-table-wrap"><table className="results-table"><thead><tr><th>NODE</th><th>VOLTAGE</th>{results.analysis === 'ac' && <th>PHASE</th>}<th>CONNECTED TERMINALS</th></tr></thead><tbody>{results.nodes.map((node) => { const terminalCount = results.terminalNodes.filter((terminal) => terminal.nodeIndex === node.index).length; return <tr key={node.node} className={hoveredNodeIndex === node.index ? 'node-row-hovered' : ''} onMouseEnter={() => setHoveredNodeIndex(node.index)} onMouseLeave={() => setHoveredNodeIndex(null)}><td><span className="table-dot" />{node.node}</td><td className="mono">{formatValue(node.voltage, 'V')}</td>{results.analysis === 'ac' && <td className="mono">{formatValue(node.phase, '°')}</td>}<td>{terminalCount} terminals</td></tr>; })}</tbody></table></div> : <div className="results-empty">Run an analysis to see node voltages.</div>)}
            {resultsTab === 'equations' && (results ? <div className="equation-workspace"><section className="equation-block"><div className="equation-block-head"><strong>Nodal analysis · MNA</strong><small>{results.equations?.nodal?.length || 0} equations</small></div>{results.equations?.nodal?.length ? <div className="equation-list">{results.equations.nodal.map((equation, index) => <code key={`n-${index}`}>{equation}</code>)}</div> : <div className="equation-note">No nodal equations were returned.</div>}</section><section className="equation-block"><div className="equation-block-head"><strong>Mesh analysis</strong><small>{results.equations?.mesh?.length || 0} loops</small></div>{results.equations?.mesh?.length ? <div className="equation-list">{results.equations.mesh.map((equation, index) => <code key={`m-${index}`}>{equation}</code>)}</div> : <div className="equation-note">{results.equations?.meshReason || 'No independent loops were found.'}</div>}</section></div> : <div className="results-empty">Run an analysis to generate nodal and mesh equations.</div>)}
            {resultsTab === 'time' && (results?.analysis === 'tran' ? (() => {
              const voltageTraces = results.componentVoltageTraces || [];
              const activeVoltageTrace = voltageTraces.find((entry) => entry.id === voltageTracePart)
                || voltageTraces.find((entry) => entry.type === 'C') || voltageTraces[0];
              const activeTrace = results.componentTraces.find((entry) => entry.id === (tracePart || results.componentTraces[0]?.id)) || results.componentTraces[0];
              const traceOptions = (traces) => traces.map((trace) => <option key={trace.id} value={trace.id}>{trace.label} · {TYPES[trace.type]?.name || trace.type}</option>);
              return <div className="time-domain-workspace">
                <section className="equation-block"><div className="equation-block-head"><strong>Voltage across element</strong><select className="trace-select" value={activeVoltageTrace?.id || ''} onChange={(event) => setVoltageTracePart(event.target.value)}>{traceOptions(voltageTraces)}</select></div><div className="trace-meta">{results.points} samples · stop {formatTimeAxis(results.tstop)} · step {formatTimeAxis(results.tstep)}</div><TransientChart times={results.times} series={activeVoltageTrace ? [{ key: activeVoltageTrace.id, name: `V(${activeVoltageTrace.label})`, samples: activeVoltageTrace.samples }] : []} unit="V" /></section>
                <section className="equation-block"><div className="equation-block-head"><strong>Current through element</strong><select className="trace-select" value={activeTrace?.id || ''} onChange={(event) => setTracePart(event.target.value)}>{traceOptions(results.componentTraces)}</select></div><div className="trace-meta">{results.points} samples · stop {formatTimeAxis(results.tstop)} · step {formatTimeAxis(results.tstep)}</div><TransientChart times={results.times} series={activeTrace ? [{ key: activeTrace.id, name: `I(${activeTrace.label})`, samples: activeTrace.samples }] : []} unit="A" /></section>
              </div>;
            })() : <div className="results-empty"><span className="empty-wave">∿</span><span>Switch the toolbar to TRAN and run the analysis.</span></div>)}
            {resultsTab === 'superposition' && (results?.superposition?.applicable ? <div className="results-table-wrap superposition-wrap"><div className="equation-note superposition-method">{results.superposition.method}{results.superposition.verified ? ' Contributions verified against the combined solve.' : ''}</div><table className="results-table"><thead><tr><th>NODE</th>{results.superposition.sources.map((source) => <th key={source.id}>{source.label} ALONE<small>{componentNominalValue(source)}</small></th>)}<th>SUM (TOTAL)</th><th>SOLVED</th></tr></thead><tbody>{results.nodes.filter((node) => node.index >= 0).map((node) => { const total = results.superposition.contributions.reduce((sum, contribution) => { const entry = contribution.nodes[node.index]; return { real: sum.real + entry.real, imaginary: sum.imaginary + entry.imaginary }; }, { real: 0, imaginary: 0 }); return <tr key={node.node}><td><span className="table-dot" />{node.node}</td>{results.superposition.contributions.map((contribution) => { const entry = contribution.nodes[node.index]; return <td key={contribution.sourceId} className="mono">{formatValue(Math.hypot(entry.real, entry.imaginary), 'V')}{results.analysis === 'ac' ? <small className="table-sub">{formatValue(Math.atan2(entry.imaginary, entry.real) * 180 / Math.PI, '°')}</small> : null}</td>; })}<td className="mono table-total">{formatValue(Math.hypot(total.real, total.imaginary), 'V')}</td><td className="mono">{formatValue(node.voltage, 'V')}</td></tr>; })}</tbody></table></div> : <div className="results-empty"><span className="empty-wave">Σ</span><span>{results?.superposition?.reason || 'Run an analysis with two or more active independent sources to see per-source contributions.'}</span></div>)}
            {resultsTab === 'meter' && <div className="meter-workspace"><div className="meter-controls-col">{meterModePicker(true)}<div className="meter-display"><span className="meter-readout-label">{meterModeLabel}</span><strong>{meterReadoutDisplay}</strong><small>{meterReadoutSub}</small></div></div>{meterProbeListView}<div className="meter-actions-col">{activeTool !== 'meter' && <button className="button button-run meter-pick" onClick={() => toggleTool('meter')}>Pick probes</button>}<button className="button button-quiet meter-reset" onClick={clearActiveMeterProbes}>Clear probes</button></div><p>{meterMode === 'current' ? 'Click any wire, pin, or component with the Meter tool to measure current.' : meterMode === 'resistance' ? 'Place RED and BLACK probes across two nodes to measure equivalent resistance.' : 'Select two pins or wires with the Meter tool. Recalculates live.'}</p></div>}
          </div>
        </section>}
        {!showResults && <button className="results-reopen" onClick={() => setShowResults(true)}>Show analysis results <Icon name="chevron" size={14} /></button>}
      </main>
      <aside className="inspector-panel"><div className="inspector-head"><div><p className="eyebrow">INSPECTOR</p><h2>{activeTool === 'inspect' ? 'Node inspector' : activeTool === 'meter' ? 'Multimeter' : selected ? 'Component' : selectedWireId ? 'Connection' : multiSelectedIds.length + multiSelectedWireIds.length > 1 ? `${multiSelectedIds.length + multiSelectedWireIds.length} selected` : 'Circuit'}</h2></div><button className="icon-button subtle" onClick={() => selected ? setSelectedId(null) : selectedWireId ? setSelectedWireId(null) : multiSelectedIds.length || multiSelectedWireIds.length ? (setMultiSelectedIds([]), setMultiSelectedWireIds([])) : setShowSettings(true)} title="Close inspector"><Icon name={selected || selectedWireId || multiSelectedIds.length || multiSelectedWireIds.length ? 'close' : 'settings'} size={16} /></button></div>
        {activeTool === 'inspect' ? (hoveredNode && results ? <div className="node-inspector">
          <div className="node-voltage-card"><span>{hoveredNode.node} · {analysis.toUpperCase()}</span><strong>{formatValue(hoveredNode.voltage, 'V')}</strong>{analysis === 'ac' && <small>Phase {formatValue(hoveredNode.phase, '°')}</small>}</div>
          <div className="inspector-section"><div className="section-title">CONNECTED PORT CURRENTS</div>{hoveredNodeFlows.length ? <div className="node-flow-list">{hoveredNodeFlows.map((flow) => <div className="node-flow-row" key={flow.label}><span className={`flow-direction ${flow.direction === 'Leaving' ? 'leaving' : 'entering'}`}>{flow.direction === 'Leaving' ? '↑' : '↓'}</span><span>{flow.label}</span><strong>{flow.current}</strong></div>)}</div> : <p className="node-inspector-note">No component terminals at this node.</p>}</div>
          <p className="node-inspector-note">Hover a terminal or wire on the schematic to inspect another node. Values use the latest circuit solution.</p>
          {!results && <button className="button button-run full-button" onClick={runSimulation}>Run analysis</button>}
        </div> : <div className="inspector-blank"><div className="blank-symbol"><Icon name="inspect" size={24} /></div><h3>Inspect a node</h3><p>Run an analysis, then hover a terminal or wire to see node voltage and current direction at each connected component port.</p>{!results && <button className="button button-run" onClick={runSimulation}>Run analysis</button>}</div>) : activeTool === 'meter' ? <div className="meter-sidecard">
          {meterModePicker(false)}
          <div className="meter-display"><span className="meter-readout-label">{meterModeLabel}</span><strong>{meterReadoutDisplay}</strong><small>{meterReadoutSub}</small></div>
          {meterProbeListView}
          <button className="button button-quiet meter-reset" onClick={clearActiveMeterProbes}>Clear probes</button>
          <p>{meterMode === 'current' ? 'Click any wire, component pin, or component on the schematic to clamp and measure current.' : meterMode === 'resistance' ? 'Place RED and BLACK probes across two pins or wires to measure DC equivalent resistance (sources zeroed).' : 'Choose two component pins or wires on the schematic. The meter recalculates from the current circuit and analysis settings.'}</p>
        </div> : selected ? <><div className={`inspector-part-banner`}><span className={`inspector-part-icon icon-${selected.type.toLowerCase()}`}>{TYPES[selected.type].mark}</span><div><strong>{TYPES[selected.type].name}</strong><small>{selected.label} · {TYPES[selected.type].description}</small></div></div><div className="inspector-section"><div className="section-title">IDENTITY</div><label className="field-label">Reference designator<input value={selected.label} onChange={(event) => patchSelected({ label: event.target.value })} /></label><label className="field-label">Component type<div className="select-like"><span>{TYPES[selected.type].name}</span><span className="muted">{selected.type}</span></div></label></div>{selected.type !== 'GND' && TYPES[selected.type].unit && <div className="inspector-section"><div className="section-title">ELECTRICAL</div>{['SW', 'BTN'].includes(selected.type) ? <label className="field-label">Switch state<button className={`switch-value ${Number(selected.value) > 0.5 ? 'closed' : ''}`} onClick={() => patchSelected({ value: Number(selected.value) > 0.5 ? 0 : 1 })}>{Number(selected.value) > 0.5 ? 'Closed' : 'Open'}</button></label> : <label className="field-label">{DEPENDENT_SOURCE_TYPES.includes(selected.type) ? 'Gain' : 'Nominal value'}<div className="input-with-unit"><input type="number" value={selected.value} onChange={(event) => patchSelected({ value: Number(event.target.value) })} /><span>{TYPES[selected.type].unit}</span></div></label>}{selected.type === 'POT' && <label className="field-label">Wiper position<div className="slider-field"><input type="range" min="0.01" max="0.99" step="0.01" value={selected.wiper ?? 0.5} onChange={(event) => patchSelected({ wiper: Number(event.target.value) })} /><span>{Math.round((selected.wiper ?? 0.5) * 100)}%</span></div></label>}{['V', 'AC', 'BATT'].includes(selected.type) && <div className="field-note"><span className="tiny-info">i</span> AC analysis uses this value as the source magnitude.</div>}</div>}{DEPENDENT_SOURCE_TYPES.includes(selected.type) && <div className="inspector-section"><div className="section-title">CONTROL EXPRESSION</div><label className="field-label">Control mode<div className="mode-picker"><button className={selected.controlMode !== 'reference' ? 'selected' : ''} onClick={() => patchSelected({ controlMode: 'pins' })}>Pin control</button><button className={selected.controlMode === 'reference' ? 'selected' : ''} onClick={() => { if (!dependentControlOptions.length) { setToast(CURRENT_CONTROLLED_TYPES.includes(selected.type) ? 'Add a voltage or current source to reference its current.' : 'Add another supported component to reference its voltage.'); return; } patchSelected({ controlMode: 'reference', controlReferenceId: dependentControlOptions.some((part) => part.id === selected.controlReferenceId) ? selected.controlReferenceId : dependentControlOptions[0].id }); }}>Reference</button></div></label>{selected.controlMode === 'reference' ? <><label className="field-label">{CURRENT_CONTROLLED_TYPES.includes(selected.type) ? 'Current through element' : 'Voltage across element'}<select value={selected.controlReferenceId || ''} onChange={(event) => patchSelected({ controlReferenceId: event.target.value })}><option value="">Select a circuit element…</option>{selected.controlReferenceId && !dependentControlOptions.some((part) => part.id === selected.controlReferenceId) && <option value={selected.controlReferenceId} disabled>{dependentControlReference?.label || 'Missing element'} · unavailable in {analysis.toUpperCase()}</option>}{dependentControlOptions.map((part) => <option key={part.id} value={part.id}>{part.label} · {TYPES[part.type]?.name || part.type}</option>)}</select></label><div className="assignment-expression"><span>ASSIGNMENT</span><code>{selected.label} = {selected.value} × {CURRENT_CONTROLLED_TYPES.includes(selected.type) ? 'I' : 'V'}({dependentControlReference?.label || '…'})</code></div><div className="field-note"><span className="tiny-info">i</span>{CURRENT_CONTROLLED_TYPES.includes(selected.type) ? 'This uses the referenced source current, like a gain × I(V1) assignment.' : 'This uses the voltage across the selected element’s first two pins.'}</div></> : <div className="field-note"><span className="tiny-info">i</span>Wire the + and − control pins on the diamond to set the control expression.</div>}</div>}<div className="inspector-section"><div className="section-title">PLACEMENT</div><div className="coordinate-fields"><label className="field-label">X<input type="number" value={Math.round(selected.x)} onChange={(event) => patchSelected({ x: Number(event.target.value) })} /></label><label className="field-label">Y<input type="number" value={Math.round(selected.y)} onChange={(event) => patchSelected({ y: Number(event.target.value) })} /></label></div><label className="field-label rotation-label">Rotation<select value={selected.rotation || 0} onChange={(event) => patchSelected({ rotation: Number(event.target.value) })}><option value="0">0°</option><option value="90">90°</option><option value="180">180°</option><option value="270">270°</option></select></label></div><div className="inspector-bottom-actions"><button className="button button-danger" onClick={removeSelected}><Icon name="trash" size={15} /> Delete component</button></div></> : selectedWireId ? <div className="inspector-blank"><div className="blank-symbol"><Icon name="wire" size={24} /></div><h3>Wire connection</h3><p>Conductive path between two circuit nodes.</p><button className="button button-danger" onClick={removeSelected}><Icon name="trash" size={15} /> Delete wire</button></div> : <><div className="circuit-summary"><div className="summary-number"><span>{circuit.components.length}</span><small>PARTS</small></div><div className="summary-number"><span>{circuit.wires.length}</span><small>WIRES</small></div><div className="summary-number"><span>{results?.nodes.length ?? '—'}</span><small>NODES</small></div></div>{multiSelectedIds.length + multiSelectedWireIds.length > 1 && <div className="multi-selection-card"><strong>{multiSelectedIds.length + multiSelectedWireIds.length} items selected</strong><button className="button button-danger" onClick={removeSelected}><Icon name="trash" size={14} /> Delete selection</button></div>}<div className="inspector-section"><div className="section-title">CIRCUIT DETAILS</div><label className="field-label">Name<input value={projectName} onChange={(event) => { setProjectName(event.target.value); setSaved(false); }} /></label><label className="field-label">Analysis mode<div className="mode-picker"><button className={analysis === 'dc' ? 'selected' : ''} onClick={() => setAnalysis('dc')}>DC</button><button className={analysis === 'ac' ? 'selected' : ''} onClick={() => setAnalysis('ac')}>AC</button></div></label>{analysis === 'ac' && <label className="field-label">Frequency<div className="input-with-unit"><input type="number" min="0.01" value={frequency} onChange={(event) => setFrequency(Number(event.target.value))} /><span>Hz</span></div></label>}</div><div className="inspector-section"><div className="section-title">SIMULATION</div><div className="info-card"><span className="info-card-icon"><Icon name="bolt" size={16} /></span><div><strong>{results ? 'Solution converged' : 'Ready to simulate'}</strong><p>{results ? `${results.nodes.length} node voltages calculated.` : 'Run an analysis to calculate node voltages and branch currents.'}</p></div></div><button className="button button-run full-button" onClick={runSimulation}><Icon name="play" size={14} /> Run {analysis.toUpperCase()} analysis</button></div><div className="inspector-spacer" /><div className="inspector-help"><span>⌘</span><div><strong>Keyboard shortcuts</strong><p><kbd>R</kbd> rotate / resistor&nbsp; <kbd>W</kbd> wire&nbsp; <kbd>Esc</kbd> select</p></div></div></>}
      </aside>
    </div>
    <footer className="workbench-footer"><span>DC / AC CIRCUIT SIMULATOR</span><span className="footer-center"><span className="online-dot" /> All systems ready</span><span>HELP <kbd>?</kbd></span></footer>
    {showProjects && <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowProjects(false); }}><div className="dialog project-dialog"><div className="dialog-head"><div><p className="eyebrow">YOUR WORKSPACE</p><h2>Saved circuits</h2></div><button className="icon-button subtle" onClick={() => setShowProjects(false)}><Icon name="close" /></button></div><div className="project-list">{!user ? <div className="no-projects"><span className="empty-spark">✳</span><strong>Sign in to access your circuits</strong><p>Saved circuits belong to your Google account.</p><a className="button button-google" href={`/api/auth/google?next=${encodeURIComponent(isSharedView ? window.location.pathname : '/')}`}><span className="google-g">G</span> Sign in with Google</a></div> : projects.length ? projects.map((project) => <button key={project.id} className={`project-row ${projectId === project.id ? 'current' : ''}`} onClick={() => openProjectPreview(project)}><span className="project-row-icon"><Icon name="bolt" size={18} /></span><span className="project-row-copy"><strong>{project.name}</strong><small>Updated {new Date(project.updatedAt).toLocaleString()}</small></span><Icon name="chevron" size={16} /></button>) : <div className="no-projects"><span className="empty-spark">✳</span><strong>No saved circuits yet</strong><p>Save a circuit to your Google account to find it here later.</p></div>}</div><div className="dialog-foot"><span>{user ? `Signed in as ${user.email}` : 'Sign in with Google to save circuits to your account.'}</span><button className="button button-run" onClick={startNewCircuit}><Icon name="plus" size={15} /> New circuit</button></div></div></div>}
    {projectPreview && <div className="modal-scrim preview-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) { setProjectPreview(null); setRenamingPreview(false); } }}><div className="dialog circuit-preview-dialog"><div className="dialog-head"><div><p className="eyebrow">CIRCUIT PREVIEW</p>{renamingPreview ? <input className="preview-name-input" value={previewNameDraft} maxLength={80} onChange={(event) => setPreviewNameDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') commitPreviewRename(); if (event.key === 'Escape') setRenamingPreview(false); }} autoFocus /> : <h2>{projectPreview.name}</h2>}<small className="preview-updated">Updated {new Date(projectPreview.updatedAt).toLocaleString()}</small></div><button className="icon-button subtle" onClick={() => { setProjectPreview(null); setRenamingPreview(false); }}><Icon name="close" /></button></div>{projectPreview.loading ? <div className="circuit-preview-loading"><span className="online-dot" /> Loading schematic preview…</div> : <><div className="circuit-preview-stage"><CircuitPreview circuit={projectPreview.circuit} /></div><div className="preview-circuit-stats"><span>{projectPreview.circuit?.components?.length || 0} components</span><span>{projectPreview.circuit?.wires?.length || 0} wires</span><code>{projectPreview.id}</code></div>{renamingPreview && <div className="preview-rename-actions"><button className="button button-quiet" onClick={() => setRenamingPreview(false)}>Cancel</button><button className="button button-run" onClick={commitPreviewRename}>Save name</button></div>}<div className="preview-actions"><button className="button button-run" onClick={() => openProject(projectPreview.id)}><Icon name="folder" size={15} /> Open circuit</button><button className="button button-quiet" onClick={() => copyProjectLink(projectPreview.id)}><Icon name="link" size={15} /> Share</button><button className="button button-quiet" onClick={() => { setPreviewNameDraft(projectPreview.name); setRenamingPreview(true); }}><Icon name="edit" size={15} /> Rename</button><button className="button button-danger preview-delete" onClick={() => deleteSavedProject(projectPreview)}><Icon name="trash" size={15} /> Delete</button></div></>}</div></div>}
    {showSettings && <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowSettings(false); }}><div className="dialog settings-dialog"><div className="dialog-head"><div><p className="eyebrow">PREFERENCES</p><h2>Workbench settings</h2></div><button className="icon-button subtle" onClick={() => setShowSettings(false)}><Icon name="close" /></button></div><div className="settings-list"><div className="setting-row"><div><strong>Canvas grid</strong><small>Show a precision dot grid behind the schematic.</small></div><button className={`switch ${settings.grid ? 'on' : ''}`} onClick={() => setSettings({ ...settings, grid: !settings.grid })} aria-label="Toggle grid"><span /></button></div><div className="setting-row"><div><strong>Snap to grid</strong><small>Align parts and wire endpoints to 20 unit steps.</small></div><button className={`switch ${settings.snap ? 'on' : ''}`} onClick={() => setSettings({ ...settings, snap: !settings.snap })} aria-label="Toggle snap"><span /></button></div><div className="setting-row"><div><strong>Component labels</strong><small>Show reference designators on the canvas.</small></div><button className={`switch ${settings.showLabels ? 'on' : ''}`} onClick={() => setSettings({ ...settings, showLabels: !settings.showLabels })} aria-label="Toggle labels"><span /></button></div><div className="setting-row"><div><strong>Appearance</strong><small>Choose the workbench color theme.</small></div><div className="theme-switch"><button className={settings.theme === 'dark' ? 'selected' : ''} onClick={() => setSettings({ ...settings, theme: 'dark' })}>Dark</button><button className={settings.theme === 'light' ? 'selected' : ''} onClick={() => setSettings({ ...settings, theme: 'light' })}>Light</button></div></div><div className="setting-row"><div><strong>Default AC frequency</strong><small>Used when switching a circuit to AC analysis.</small></div><label className="input-with-unit settings-frequency"><input type="number" min="0.01" value={settings.frequency} onChange={(event) => { const value = Number(event.target.value); setSettings({ ...settings, frequency: value }); setFrequency(value); }} /><span>Hz</span></label></div><div className="setting-row"><div><strong>Usage analytics</strong><small>{firebaseReady ? 'Anonymous usage events and page performance via Firebase. No personal data is collected.' : 'Firebase Analytics is active on this deployment once configured. You can opt out at any time.'}</small><span className={`mcp-status ${firebaseReady && analyticsOn ? 'ready' : ''}`} style={{ marginLeft: 'auto' }}><i />{!analyticsOn ? 'OPTED OUT' : firebaseReady ? 'ACTIVE' : 'NOT CONFIGURED'}</span></div><button className={`switch ${analyticsOn ? 'on' : ''}`} onClick={() => { const next = !analyticsOn; setAnalyticsOn(next); setAnalyticsOptIn(next); logCmEvent('analytics_opt_in', { enabled: next }); }} aria-label="Toggle usage analytics"><span /></button></div><div className="mcp-connector"><div className="mcp-connector-top"><span className="mcp-icon"><Icon name="bolt" size={16} /></span><div><strong>AI agent connection</strong><small>Let an AI create, save, and simulate circuits in your workspace.</small></div><span className={`mcp-status ${mcpEnabled || mcpCanGenerate ? 'ready' : ''}`}><i />{mcpEnabled ? 'ENABLED' : mcpCanGenerate ? 'READY' : 'SIGN IN'}</span></div><div className="mcp-endpoint-row"><code>{location.origin}/mcp</code><button className="button button-quiet" onClick={async () => { await navigator.clipboard?.writeText(`${location.origin}/mcp`); setToast('MCP endpoint copied.'); }}>Copy endpoint</button></div>{generatedMcpToken ? <div className="mcp-token-row"><input className="mcp-token-input" value={generatedMcpToken} readOnly /><button className="button button-run" onClick={async () => { await navigator.clipboard?.writeText(generatedMcpToken); setToast('MCP access token copied.'); }}>Copy token</button></div> : mcpCanGenerate ? <button className="button button-run mcp-generate" onClick={async () => { try { const response = await fetch('/api/auth/mcp-token', { method: 'POST' }); const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Could not create an MCP token.'); setGeneratedMcpToken(data.token); setMcpEnabled(true); logCmEvent('mcp_token_generated', { rotated: mcpEnabled }); setToast('Token created. Copy it now; it is shown once.'); } catch (error) { setToast(error.message); } }}>{mcpEnabled ? 'Rotate personal token' : 'Generate personal token'}</button> : <p>Sign in with Google to create a private MCP token for your projects.</p>}<p>In ChatGPT (Developer Mode / Connectors), add the endpoint URL above with <strong>OAuth</strong> authentication—no manual token needed. For CLI/Bearer MCP clients, generate a token above and send <code>Authorization: Bearer …</code>.</p></div></div><div className="dialog-foot"><span>Preferences are stored in this browser.</span><button className="button button-run" onClick={() => setShowSettings(false)}><Icon name="check" size={15} /> Done</button></div></div></div>}
    {contextMenu && <div className={`windows-menu context-menu ${contextMenu.submenuLeft ? 'submenu-left' : ''}`} style={{ left: contextMenu.x, top: contextMenu.y, '--context-y': `${contextMenu.y}px` }} onContextMenu={(event) => event.preventDefault()}>
      <div className="context-icon-row"><button title="Cut" disabled={!selected && !selectedWireId && !multiSelectedIds.length && !multiSelectedWireIds.length} onClick={() => runContextAction('cut')}><Icon name="scissors" size={15} /></button><button title="Copy" disabled={!selected && !selectedWireId && !multiSelectedIds.length && !multiSelectedWireIds.length} onClick={() => runContextAction('copy')}><Icon name="copy" size={15} /></button><button title="Paste" disabled={!clipboardData} onClick={() => runContextAction('paste')}><Icon name="copy" size={15} /></button><button title="Duplicate" disabled={!selected} onClick={() => runContextAction('duplicate')}><Icon name="plus" size={15} /></button><button title="Delete" disabled={!selected && !selectedWireId && !multiSelectedIds.length && !multiSelectedWireIds.length} onClick={() => runContextAction('delete')}><Icon name="trash" size={15} /></button><button title="Rotate 90° (R)" disabled={!selected && !multiSelectedIds.length} onClick={() => runContextAction('rotate')}><Icon name="rotate" size={15} /></button><button title="Flip horizontally" disabled={!selected && !multiSelectedIds.length} onClick={() => runContextAction('flip-x')}><Icon name="flipH" size={15} /></button><button title="Flip vertically" disabled={!selected && !multiSelectedIds.length} onClick={() => runContextAction('flip-y')}><Icon name="flipV" size={15} /></button></div>
      <div className="menu-divider" />
      <button className="menu-row" disabled={!editHistory.past.length} onClick={() => runContextAction('undo')}><span className="menu-icon"><Icon name="undo" size={15} /></span><span>Undo</span><kbd>Ctrl+Z</kbd></button>
      <button className="menu-row" disabled={!editHistory.future.length} onClick={() => runContextAction('redo')}><span className="menu-icon"><Icon name="redo" size={15} /></span><span>Redo</span><kbd>Ctrl+Shift+Z</kbd></button>
      {(selected || multiSelectedIds.length > 0) && <><button className="menu-row" onClick={() => runContextAction('rotate')}><span className="menu-icon"><Icon name="rotate" size={15} /></span><span>Rotate 90°</span><kbd>R</kbd></button><button className="menu-row" onClick={() => runContextAction('flip-x')}><span className="menu-icon"><Icon name="flipH" size={15} /></span><span>Flip horizontally</span></button><button className="menu-row" onClick={() => runContextAction('flip-y')}><span className="menu-icon"><Icon name="flipV" size={15} /></span><span>Flip vertically</span></button><div className="menu-divider" /></>}
      <div className="menu-sub-anchor" onMouseEnter={() => setContextSubmenu('new')}><button className="menu-row" onClick={() => setContextSubmenu('new')}><span className="menu-icon"><Icon name="plus" size={15} /></span><span>New component</span><span className="menu-arrow">›</span></button>{contextSubmenu === 'new' && <div className="windows-menu menu-submenu component-submenu">{COMPONENT_GROUPS.map((group) => <div className="component-menu-group" key={group}><div className="component-menu-heading">{group}</div>{Object.keys(TYPES).filter((type) => TYPES[type].group === group).map((type) => <button className="menu-row" key={type} onClick={() => runContextAction(`place:${type}`)}><span className={`menu-icon component-menu-mark mark-${type.toLowerCase()}`}>{TYPES[type].mark.slice(0, 2)}</span><span>{TYPES[type].name}</span>{TYPES[type].shortcut && <kbd>{TYPES[type].shortcut}</kbd>}</button>)}</div>)}</div>}</div>
      <button className="menu-row" onClick={() => runContextAction('wire')}><span className="menu-icon"><Icon name="wire" size={15} /></span><span>Start wiring</span><kbd>W</kbd></button>
      <div className="menu-divider" />
      <button className="menu-row" onClick={() => runContextAction('grid')}><span className="menu-icon"><Icon name="grid" size={15} /></span><span>Show grid</span><span className={`menu-check ${settings.grid ? 'checked' : ''}`}>✓</span></button>
      <button className="menu-row" onClick={() => runContextAction('snap')}><span className="menu-icon"><Icon name="bolt" size={15} /></span><span>Snap to grid</span><span className={`menu-check ${settings.snap ? 'checked' : ''}`}>✓</span></button>
      <button className="menu-row" onClick={() => runContextAction('fit')}><span className="menu-icon">⌗</span><span>Fit workbench</span></button>
      <button className="menu-row" onClick={() => runContextAction('simulate')}><span className="menu-icon"><Icon name="play" size={15} /></span><span>Run analysis</span><kbd>↵</kbd></button>
      <div className="menu-divider" /><button className="menu-row" onClick={() => runContextAction('settings')}><span className="menu-icon"><Icon name="settings" size={15} /></span><span>Workbench settings</span></button>
      <div className="menu-footnote">Circuit Maker · context actions</div>
    </div>}
    {toast && <div className="toast"><span className="toast-check">✓</span>{toast}</div>}
  </div>;
}

createRoot(document.getElementById('root')).render(<App />);
