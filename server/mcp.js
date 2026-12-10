import {
  TYPES,
  COMPONENT_GROUPS,
  DEPENDENT_SOURCE_TYPES,
  GRID_STEP,
  GRID_VERSION,
  SOLVER_SUPPORTED_TYPES,
  componentDesignator,
  componentPinOffsets,
  componentPins,
  ensureUniqueReferenceLabels,
  moveComponentAndConnections,
  roundGrid,
  smartOrthogonalWirePoints,
  uniqueReferenceLabel
} from '../shared/catalog.js';
import {
  measureResistance,
  measureWireCurrent,
  normalizeCircuitGrid,
  simulateCircuit
} from '../shared/solver.js';

const shareUrlFor = (baseUrl, id) => `${baseUrl}/circuit/${id}`;

function describeComponentPins(component) {
  return componentPins(component).map((pin, pinIndex) => ({ pinIndex, x: pin.x, y: pin.y }));
}

function summarizeProjectCircuit(baseUrl, project, circuit) {
  return {
    id: project.id,
    name: project.name,
    shareUrl: shareUrlFor(baseUrl, project.id),
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    circuit,
    componentPins: (circuit.components || []).map((component) => ({
      id: component.id,
      label: component.label,
      type: component.type,
      value: component.value,
      x: component.x,
      y: component.y,
      rotation: component.rotation || 0,
      pins: describeComponentPins(component)
    }))
  };
}

function findComponent(components, { componentId, label } = {}) {
  if (componentId) {
    const byId = components.find((item) => item.id === componentId);
    if (byId) return byId;
  }
  if (label) {
    const needle = String(label).trim().toLowerCase();
    return components.find((item) => String(item.label || '').trim().toLowerCase() === needle) || null;
  }
  return null;
}

function resolveControlReferenceId(components, requestedRef, excludeId) {
  if (!requestedRef) return '';
  const match = findComponent(components, { componentId: requestedRef, label: requestedRef });
  if (match && match.id !== excludeId) return match.id;
  return String(requestedRef);
}

function resolveEndpoint(components, spec) {
  if (!spec || typeof spec !== 'object') throw new Error('Endpoint specification is required.');
  if (spec.componentId || spec.label) {
    const part = findComponent(components, { componentId: spec.componentId, label: spec.label });
    if (!part) throw new Error(`Component "${spec.componentId || spec.label}" not found.`);
    const pins = componentPins(part);
    const pinIndex = Number.isInteger(spec.pinIndex) ? spec.pinIndex : 0;
    if (pinIndex < 0 || pinIndex >= pins.length) {
      throw new Error(`Invalid pinIndex ${pinIndex} for ${part.label} (${pins.length} pins).`);
    }
    return { x: pins[pinIndex].x, y: pins[pinIndex].y };
  }
  if (Number.isFinite(Number(spec.x)) && Number.isFinite(Number(spec.y))) {
    return { x: roundGrid(Number(spec.x)), y: roundGrid(Number(spec.y)) };
  }
  throw new Error('Endpoint must specify either { componentId/label, pinIndex } or { x, y }.');
}

function resolveProbeSpec(circuit, spec, allowComponent = false) {
  if (!spec || typeof spec !== 'object') throw new Error('Probe specification is required.');
  if (spec.wireId) {
    const wire = (circuit.wires || []).find((item) => item.id === spec.wireId);
    if (!wire) throw new Error(`Wire "${spec.wireId}" not found.`);
    const point = Number.isFinite(Number(spec.x)) && Number.isFinite(Number(spec.y))
      ? { x: Number(spec.x), y: Number(spec.y) }
      : { x: (Number(wire.x1) + Number(wire.x2)) / 2, y: (Number(wire.y1) + Number(wire.y2)) / 2 };
    return { kind: 'wire', wireId: wire.id, point };
  }
  const part = findComponent(circuit.components || [], { componentId: spec.componentId, label: spec.label });
  if (!part) throw new Error(`Component "${spec.componentId || spec.label}" not found.`);
  if (Number.isInteger(spec.pinIndex)) {
    const pins = componentPins(part);
    if (spec.pinIndex < 0 || spec.pinIndex >= pins.length) {
      throw new Error(`Invalid pinIndex ${spec.pinIndex} for ${part.label}.`);
    }
    return { kind: 'pin', componentId: part.id, pinIndex: spec.pinIndex };
  }
  if (allowComponent) return { kind: 'component', componentId: part.id };
  throw new Error(`Voltage and resistance probes require a pinIndex on ${part.label} or a wireId.`);
}

function normalizeIncomingCircuit(rawCircuit = {}) {
  const rawComponents = Array.isArray(rawCircuit.components) ? rawCircuit.components : [];
  const components = rawComponents.map((item, index) => {
    const type = String(item?.type || '').toUpperCase();
    if (!TYPES[type]) throw new Error(`Unsupported component type "${item?.type}". Call get_catalog to see valid types.`);
    const id = String(item.id || `${type.toLowerCase()}_${crypto.randomUUID().slice(0, 7)}`);
    const value = item.value !== undefined ? Number(item.value) : TYPES[type].value;
    return {
      ...item,
      id,
      type,
      label: item.label ? String(item.label).trim() : '',
      value: Number.isFinite(value) ? value : TYPES[type].value,
      x: roundGrid(Number(item.x) || 240 + (index % 4) * 160),
      y: roundGrid(Number(item.y) || 240 + Math.floor(index / 4) * 140),
      rotation: Number(item.rotation) || 0,
      ...(type === 'POT' ? { wiper: Number.isFinite(Number(item.wiper)) ? Number(item.wiper) : 0.5 } : {}),
      ...(DEPENDENT_SOURCE_TYPES.includes(type) ? { controlMode: item.controlMode || 'pins', controlReferenceId: item.controlReferenceId || '' } : {})
    };
  });
  const uniqueComponents = ensureUniqueReferenceLabels(components).map((part) => (
    DEPENDENT_SOURCE_TYPES.includes(part.type) && part.controlReferenceId
      ? { ...part, controlReferenceId: resolveControlReferenceId(components, part.controlReferenceId, part.id) }
      : part
  ));

  const rawWires = Array.isArray(rawCircuit.wires) ? rawCircuit.wires : [];
  const wires = rawWires.map((wire) => {
    let start; let end;
    if (wire.from && wire.to) {
      start = resolveEndpoint(uniqueComponents, wire.from);
      end = resolveEndpoint(uniqueComponents, wire.to);
    } else {
      start = { x: roundGrid(Number(wire.x1) || 0), y: roundGrid(Number(wire.y1) || 0) };
      end = { x: roundGrid(Number(wire.x2) || 0), y: roundGrid(Number(wire.y2) || 0) };
    }
    const id = String(wire.id || `wire_${crypto.randomUUID().slice(0, 7)}`);
    const points = Array.isArray(wire.points) && wire.points.length >= 2
      ? wire.points.map((pt) => ({ x: roundGrid(Number(pt.x) || 0), y: roundGrid(Number(pt.y) || 0) }))
      : smartOrthogonalWirePoints(start, end, uniqueComponents, []);
    return {
      id,
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      ...(points.length > 2 ? { points } : {})
    };
  });
  return normalizeCircuitGrid({ gridVersion: GRID_VERSION, components: uniqueComponents, wires });
}

async function loadOwnedProject(store, projectId, owner) {
  const project = await store.projectById(String(projectId || ''), owner);
  if (!project) throw new Error(`Project "${projectId}" not found.`);
  return { project, circuit: normalizeCircuitGrid(JSON.parse(project.circuitJson)) };
}

export const mcpTools = [
  {
    name: 'get_catalog',
    description: 'List all available schematic component types, units, default values, simulation support, and pin offsets at rotation 0.',
    inputSchema: {
      type: 'object',
      properties: {
        group: { type: 'string', enum: COMPONENT_GROUPS },
        simulatedOnly: { type: 'boolean', description: 'Only return components supported by the DC/AC solver.' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'list_projects',
    description: 'List all saved circuit projects in your Circuit Maker workspace.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'get_project',
    description: 'Load a saved circuit project by ID, including components, wires, share URL, and exact pin coordinates.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Project UUID' } },
      required: ['id'],
      additionalProperties: false
    }
  },
  {
    name: 'create_circuit',
    description: 'Create a new saved circuit project. Components and wires are optional (omit them to start empty and add parts incrementally). Wires can specify x1/y1/x2/y2 or pin endpoints { from: { label, pinIndex }, to: { label, pinIndex } }.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Project name' },
        components: { type: 'array', items: { type: 'object' } },
        wires: { type: 'array', items: { type: 'object' } }
      },
      required: ['name'],
      additionalProperties: false
    }
  },
  {
    name: 'save_circuit',
    description: 'Create or overwrite a saved circuit project from a complete circuit object.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Optional existing project UUID to update' },
        name: { type: 'string' },
        circuit: {
          type: 'object',
          properties: {
            components: { type: 'array', items: { type: 'object' } },
            wires: { type: 'array', items: { type: 'object' } }
          },
          required: ['components', 'wires']
        }
      },
      required: ['name', 'circuit'],
      additionalProperties: false
    }
  },
  {
    name: 'update_circuit',
    description: 'Rename or replace the schematic of an existing saved circuit project.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Project UUID' },
        name: { type: 'string' },
        circuit: {
          type: 'object',
          properties: {
            components: { type: 'array', items: { type: 'object' } },
            wires: { type: 'array', items: { type: 'object' } }
          },
          required: ['components', 'wires']
        }
      },
      required: ['id'],
      additionalProperties: false
    }
  },
  {
    name: 'delete_project',
    description: 'Permanently delete a saved circuit project by ID.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false
    }
  },
  {
    name: 'add_component',
    description: 'Add a component (e.g. R, V, AC, I, C, L, GND, POT, SW, VCVS, VCCS, CCCS, CCVS) to an existing saved project and return its ID, label, and exact pin coordinates.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        type: { type: 'string', description: 'Component type code such as R, V, AC, I, C, L, GND, POT, SW, VCVS, VCCS, CCCS, CCVS' },
        x: { type: 'number', description: 'Grid X coordinate (snapped to 20-unit grid)' },
        y: { type: 'number', description: 'Grid Y coordinate (snapped to 20-unit grid)' },
        label: { type: 'string', description: 'Reference designator like R1, V1, GND' },
        value: { type: 'number', description: 'Electrical value (Ohms, Volts, Amps, Farads, Henrys, gain)' },
        rotation: { type: 'number', enum: [0, 90, 180, 270] },
        flipX: { type: 'boolean' },
        flipY: { type: 'boolean' },
        wiper: { type: 'number', description: 'Potentiometer wiper position (0.01..0.99)' },
        controlMode: { type: 'string', enum: ['pins', 'reference'] },
        controlReferenceId: { type: 'string', description: 'Component ID or label for reference-mode dependent sources' }
      },
      required: ['projectId', 'type'],
      additionalProperties: false
    }
  },
  {
    name: 'update_component',
    description: 'Update an existing component in a saved project (value, label, position, rotation, flips, wiper, dependent source control). Automatically moves connected wires.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        componentId: { type: 'string' },
        targetLabel: { type: 'string', description: 'Locate component by its current label if componentId is not passed' },
        label: { type: 'string', description: 'New reference label' },
        value: { type: 'number' },
        x: { type: 'number' },
        y: { type: 'number' },
        rotation: { type: 'number', enum: [0, 90, 180, 270] },
        flipX: { type: 'boolean' },
        flipY: { type: 'boolean' },
        wiper: { type: 'number' },
        controlMode: { type: 'string', enum: ['pins', 'reference'] },
        controlReferenceId: { type: 'string' }
      },
      required: ['projectId'],
      additionalProperties: false
    }
  },
  {
    name: 'remove_component',
    description: 'Remove a component from a saved project by componentId or label.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        componentId: { type: 'string' },
        label: { type: 'string' },
        removeAttachedWires: { type: 'boolean', description: 'Defaults to true' }
      },
      required: ['projectId'],
      additionalProperties: false
    }
  },
  {
    name: 'add_wire',
    description: 'Connect two points or component pins in a saved project with an orthogonal wire. Prefer passing from/to as { label, pinIndex } or { componentId, pinIndex }.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        from: {
          type: 'object',
          properties: {
            componentId: { type: 'string' },
            label: { type: 'string' },
            pinIndex: { type: 'number' },
            x: { type: 'number' },
            y: { type: 'number' }
          }
        },
        to: {
          type: 'object',
          properties: {
            componentId: { type: 'string' },
            label: { type: 'string' },
            pinIndex: { type: 'number' },
            x: { type: 'number' },
            y: { type: 'number' }
          }
        },
        x1: { type: 'number' },
        y1: { type: 'number' },
        x2: { type: 'number' },
        y2: { type: 'number' },
        points: { type: 'array', items: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'] } }
      },
      required: ['projectId'],
      additionalProperties: false
    }
  },
  {
    name: 'remove_wire',
    description: 'Remove a wire by wireId from a saved project.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        wireId: { type: 'string' }
      },
      required: ['projectId', 'wireId'],
      additionalProperties: false
    }
  },
  {
    name: 'simulate_circuit',
    description: 'Run DC operating point, AC phasor, or transient time-domain simulation on either a saved project (by projectId) or an inline circuit object. Transient uses backward-Euler companion models (v_C(0)=0, i_L(0)=0); AC sources follow value·sin(2πf·t) and CLK toggles at f. Returns node voltages, component voltages/currents/powers/phases (DC/AC) or time-series traces (TRAN), KCL/Mesh equations, and (when two or more independent sources are active in DC/AC) a superposition breakdown.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string', description: 'Saved project UUID to simulate' },
        circuit: {
          type: 'object',
          properties: {
            components: { type: 'array', items: { type: 'object' } },
            wires: { type: 'array', items: { type: 'object' } }
          },
          required: ['components', 'wires']
        },
        analysis: { type: 'string', enum: ['dc', 'ac', 'tran'], description: 'dc = operating point, ac = phasor at frequency, tran = time domain' },
        frequency: { type: 'number', description: 'AC/CLK frequency in Hz (default 1000)' },
        tstop: { type: 'number', description: 'Transient stop time in seconds (default 0.005)' },
        tstep: { type: 'number', description: 'Transient time step in seconds; 0/omitted = automatic' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'measure_multimeter',
    description: 'Measure voltage (V), current (A), or equivalent DC resistance (Ω, sources zeroed) on a saved project or inline circuit.',
    inputSchema: {
      type: 'object',
      properties: {
        projectId: { type: 'string' },
        circuit: {
          type: 'object',
          properties: {
            components: { type: 'array', items: { type: 'object' } },
            wires: { type: 'array', items: { type: 'object' } }
          },
          required: ['components', 'wires']
        },
        mode: { type: 'string', enum: ['voltage', 'current', 'resistance'] },
        analysis: { type: 'string', enum: ['dc', 'ac', 'tran'], description: 'tran falls back to the DC operating point for metering' },
        frequency: { type: 'number' },
        probeA: {
          type: 'object',
          description: 'First/positive probe (or target element/wire in current mode)',
          properties: { componentId: { type: 'string' }, label: { type: 'string' }, pinIndex: { type: 'number' }, wireId: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } }
        },
        probeB: {
          type: 'object',
          description: 'Second/negative probe (required for voltage and resistance modes)',
          properties: { componentId: { type: 'string' }, label: { type: 'string' }, pinIndex: { type: 'number' }, wireId: { type: 'string' } }
        }
      },
      required: ['mode', 'probeA'],
      additionalProperties: false
    }
  },
  {
    name: 'search',
    description: 'Search saved circuit projects in your Circuit Maker workspace by name or component label.',
    inputSchema: {
      type: 'object',
      properties: { query: { type: 'string' } },
      required: ['query'],
      additionalProperties: false
    }
  },
  {
    name: 'fetch',
    description: 'Fetch full schematic details for a saved circuit project by ID.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string' } },
      required: ['id'],
      additionalProperties: false
    }
  }
];

export async function executeMcpTool(store, name, args = {}, owner = 'mcp-workspace', baseUrl = 'https://circuitmaker.mohd.top') {
  if (name === 'get_catalog') {
    const entries = Object.entries(TYPES)
      .filter(([, meta]) => !args.group || meta.group === args.group)
      .filter(([type]) => !args.simulatedOnly || SOLVER_SUPPORTED_TYPES.includes(type))
      .map(([type, meta]) => {
        const pinsAtRotation0 = componentPinOffsets(type);
        return {
          type,
          name: meta.name,
          unit: meta.unit || null,
          defaultValue: meta.value,
          group: meta.group,
          simulated: SOLVER_SUPPORTED_TYPES.includes(type),
          description: meta.description,
          pinCount: pinsAtRotation0.length,
          pinsAtRotation0
        };
      });
    return {
      gridStep: GRID_STEP,
      wiringRules: 'Coordinates snap to multiples of 20. At rotation=0, two-terminal passives (R/C/L/I) have pin 0 at [-40,0] and pin 1 at [+40,0]; sources (V/AC/BATT/CLK) have pin 0 (+) at [+40,0] and pin 1 (-) at [-40,0] (use rotation=270 for + top, - bottom). Always prefer add_wire with { label, pinIndex } endpoints.',
      types: entries
    };
  }

  if (name === 'list_projects') {
    const projects = await store.projectList(owner);
    return projects.map((project) => ({ ...project, shareUrl: shareUrlFor(baseUrl, project.id) }));
  }

  if (name === 'get_project') {
    const { project, circuit } = await loadOwnedProject(store, args.id, owner);
    return summarizeProjectCircuit(baseUrl, project, circuit);
  }

  if (name === 'create_circuit') {
    const circuit = normalizeIncomingCircuit({ components: args.components || [], wires: args.wires || [] });
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const projectName = String(args.name || 'AI circuit').trim().slice(0, 80) || 'AI circuit';
    await store.insertProject(id, owner, projectName, JSON.stringify(circuit), now, now);
    return summarizeProjectCircuit(baseUrl, { id, name: projectName, createdAt: now, updatedAt: now }, circuit);
  }

  if (name === 'save_circuit') {
    const circuit = normalizeIncomingCircuit(args.circuit);
    const projectName = String(args.name || 'AI circuit').trim().slice(0, 80) || 'AI circuit';
    const now = new Date().toISOString();
    if (args.id) {
      const existing = await store.projectById(String(args.id), owner);
      if (!existing) throw new Error('Project not found.');
      await store.updateProject(projectName, JSON.stringify(circuit), now, existing.id, owner);
      return summarizeProjectCircuit(baseUrl, { id: existing.id, name: projectName, createdAt: existing.createdAt, updatedAt: now }, circuit);
    }
    const id = crypto.randomUUID();
    await store.insertProject(id, owner, projectName, JSON.stringify(circuit), now, now);
    return summarizeProjectCircuit(baseUrl, { id, name: projectName, createdAt: now, updatedAt: now }, circuit);
  }

  if (name === 'update_circuit') {
    const { project, circuit: currentCircuit } = await loadOwnedProject(store, args.id, owner);
    const nextName = args.name !== undefined ? (String(args.name).trim().slice(0, 80) || project.name) : project.name;
    const nextCircuit = args.circuit ? normalizeIncomingCircuit(args.circuit) : currentCircuit;
    const now = new Date().toISOString();
    await store.updateProject(nextName, JSON.stringify(nextCircuit), now, project.id, owner);
    return summarizeProjectCircuit(baseUrl, { id: project.id, name: nextName, createdAt: project.createdAt, updatedAt: now }, nextCircuit);
  }

  if (name === 'delete_project') {
    const result = await store.deleteProject(String(args.id || ''), owner);
    if (!result.changes) throw new Error('Project not found.');
    return { ok: true, id: args.id };
  }

  if (name === 'add_component') {
    const { project, circuit } = await loadOwnedProject(store, args.projectId, owner);
    const type = String(args.type || '').toUpperCase();
    if (!TYPES[type]) throw new Error(`Unsupported component type "${args.type}".`);
    const existingCount = circuit.components.filter((part) => part.type === type).length + 1;
    const defaultLabel = type === 'GND' ? `GND${existingCount > 1 ? existingCount : ''}` : `${componentDesignator(type)}${existingCount}`;
    const label = uniqueReferenceLabel(args.label || defaultLabel, type, circuit.components);
    const slotIndex = circuit.components.length;
    const x = args.x !== undefined ? roundGrid(Number(args.x)) : 240 + (slotIndex % 4) * 160;
    const y = args.y !== undefined ? roundGrid(Number(args.y)) : 240 + Math.floor(slotIndex / 4) * 140;
    const value = args.value !== undefined ? Number(args.value) : TYPES[type].value;
    const id = `${type.toLowerCase()}_${crypto.randomUUID().slice(0, 7)}`;
    const component = {
      id,
      type,
      label,
      value: Number.isFinite(value) ? value : TYPES[type].value,
      x,
      y,
      rotation: Number(args.rotation) || 0,
      ...(args.flipX ? { flipX: true } : {}),
      ...(args.flipY ? { flipY: true } : {}),
      ...(type === 'POT' ? { wiper: Number.isFinite(Number(args.wiper)) ? Number(args.wiper) : 0.5 } : {}),
      ...(DEPENDENT_SOURCE_TYPES.includes(type) ? {
        controlMode: args.controlMode || (args.controlReferenceId ? 'reference' : 'pins'),
        controlReferenceId: resolveControlReferenceId(circuit.components, args.controlReferenceId, id)
      } : {})
    };
    const nextCircuit = { ...circuit, components: [...circuit.components, component] };
    const now = new Date().toISOString();
    await store.updateProject(project.name, JSON.stringify(nextCircuit), now, project.id, owner);
    return {
      projectId: project.id,
      shareUrl: shareUrlFor(baseUrl, project.id),
      component,
      pins: describeComponentPins(component)
    };
  }

  if (name === 'update_component') {
    const { project, circuit } = await loadOwnedProject(store, args.projectId, owner);
    const target = findComponent(circuit.components, { componentId: args.componentId, label: args.targetLabel || (!args.componentId ? args.label : undefined) });
    if (!target) throw new Error('Component not found.');
    const patch = {};
    if (args.label !== undefined && (args.componentId || args.targetLabel)) {
      patch.label = uniqueReferenceLabel(args.label, target.type, circuit.components, target.id);
    }
    if (args.value !== undefined) patch.value = Number(args.value);
    if (args.x !== undefined) patch.x = roundGrid(Number(args.x));
    if (args.y !== undefined) patch.y = roundGrid(Number(args.y));
    if (args.rotation !== undefined) patch.rotation = Number(args.rotation);
    if (args.flipX !== undefined) patch.flipX = Boolean(args.flipX);
    if (args.flipY !== undefined) patch.flipY = Boolean(args.flipY);
    if (args.wiper !== undefined) patch.wiper = Number(args.wiper);
    if (args.controlMode !== undefined) patch.controlMode = args.controlMode;
    if (args.controlReferenceId !== undefined) patch.controlReferenceId = resolveControlReferenceId(circuit.components, args.controlReferenceId, target.id);

    const changesPlacement = ['x', 'y', 'rotation', 'flipX', 'flipY'].some((key) => Object.hasOwn(patch, key));
    const nextCircuit = changesPlacement
      ? moveComponentAndConnections(circuit, target.id, patch)
      : { ...circuit, components: circuit.components.map((part) => part.id === target.id ? { ...part, ...patch } : part) };
    const updated = nextCircuit.components.find((part) => part.id === target.id);
    const now = new Date().toISOString();
    await store.updateProject(project.name, JSON.stringify(nextCircuit), now, project.id, owner);
    return {
      projectId: project.id,
      shareUrl: shareUrlFor(baseUrl, project.id),
      component: updated,
      pins: describeComponentPins(updated),
      wireCount: nextCircuit.wires.length
    };
  }

  if (name === 'remove_component') {
    const { project, circuit } = await loadOwnedProject(store, args.projectId, owner);
    const target = findComponent(circuit.components, { componentId: args.componentId, label: args.label });
    if (!target) throw new Error('Component not found.');
    const removeAttached = args.removeAttachedWires !== false;
    const pins = componentPins(target);
    const isAttached = (wire) => {
      const endpoints = Array.isArray(wire.points) && wire.points.length >= 2
        ? [wire.points[0], wire.points.at(-1)]
        : [{ x: wire.x1, y: wire.y1 }, { x: wire.x2, y: wire.y2 }];
      return endpoints.some((ep) => pins.some((pin) => Math.hypot(ep.x - pin.x, ep.y - pin.y) <= 10));
    };
    const nextCircuit = {
      ...circuit,
      components: circuit.components.filter((part) => part.id !== target.id),
      wires: removeAttached ? circuit.wires.filter((wire) => !isAttached(wire)) : circuit.wires
    };
    const now = new Date().toISOString();
    await store.updateProject(project.name, JSON.stringify(nextCircuit), now, project.id, owner);
    return {
      projectId: project.id,
      removedId: target.id,
      remainingComponents: nextCircuit.components.length,
      remainingWires: nextCircuit.wires.length
    };
  }

  if (name === 'add_wire') {
    const { project, circuit } = await loadOwnedProject(store, args.projectId, owner);
    const start = args.from
      ? resolveEndpoint(circuit.components, args.from)
      : { x: roundGrid(Number(args.x1)), y: roundGrid(Number(args.y1)) };
    const end = args.to
      ? resolveEndpoint(circuit.components, args.to)
      : { x: roundGrid(Number(args.x2)), y: roundGrid(Number(args.y2)) };
    if (!Number.isFinite(start.x) || !Number.isFinite(start.y) || !Number.isFinite(end.x) || !Number.isFinite(end.y)) {
      throw new Error('Provide either { from, to } or { x1, y1, x2, y2 }.');
    }
    const points = Array.isArray(args.points) && args.points.length >= 2
      ? args.points.map((pt) => ({ x: roundGrid(Number(pt.x)), y: roundGrid(Number(pt.y)) }))
      : smartOrthogonalWirePoints(start, end, circuit.components, circuit.wires);
    const wire = {
      id: `wire_${crypto.randomUUID().slice(0, 7)}`,
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      ...(points.length > 2 ? { points } : {})
    };
    const nextCircuit = { ...circuit, wires: [...circuit.wires, wire] };
    const now = new Date().toISOString();
    await store.updateProject(project.name, JSON.stringify(nextCircuit), now, project.id, owner);
    return { projectId: project.id, wire, totalWires: nextCircuit.wires.length };
  }

  if (name === 'remove_wire') {
    const { project, circuit } = await loadOwnedProject(store, args.projectId, owner);
    const nextWires = circuit.wires.filter((wire) => wire.id !== args.wireId);
    if (nextWires.length === circuit.wires.length) throw new Error('Wire not found.');
    const nextCircuit = { ...circuit, wires: nextWires };
    const now = new Date().toISOString();
    await store.updateProject(project.name, JSON.stringify(nextCircuit), now, project.id, owner);
    return { projectId: project.id, removedWireId: args.wireId, remainingWires: nextWires.length };
  }

  if (name === 'simulate_circuit') {
    let targetCircuit = args.circuit;
    let projectId = null;
    if (args.projectId) {
      const loaded = await loadOwnedProject(store, args.projectId, owner);
      targetCircuit = loaded.circuit;
      projectId = loaded.project.id;
    }
    if (!targetCircuit) throw new Error('Provide either projectId or circuit.');
    const analysis = args.analysis || 'dc';
    const frequency = Number(args.frequency) || 1000;
    const solution = simulateCircuit(targetCircuit, { analysis, frequency, tstop: args.tstop, tstep: args.tstep });
    const partById = new Map((targetCircuit.components || []).map((part) => [part.id, part]));
    if (analysis === 'tran') {
      return {
        ...(projectId ? { projectId, shareUrl: shareUrlFor(baseUrl, projectId) } : {}),
        analysis: 'tran',
        tstop: solution.tstop,
        tstep: solution.tstep,
        points: solution.points,
        times: solution.times,
        nodeTraces: solution.nodeTraces.map((trace) => ({ node: trace.node, index: trace.index, samples: trace.samples.map((value) => Number(value.toFixed(8))) })),
        componentTraces: solution.componentTraces.map((trace) => ({
          id: trace.id,
          label: partById.get(trace.id)?.label || trace.label,
          type: trace.type,
          name: TYPES[trace.type]?.name || trace.type,
          samples: trace.samples.map((value) => Number(value.toFixed(10)))
        })),
        componentVoltageTraces: (solution.componentVoltageTraces || []).map((trace) => ({
          id: trace.id,
          label: partById.get(trace.id)?.label || trace.label,
          type: trace.type,
          name: TYPES[trace.type]?.name || trace.type,
          samples: trace.samples.map((value) => Number(value.toFixed(10)))
        })),
        nodes: solution.nodes.map((node) => ({ node: node.node, index: node.index, voltage: node.voltage, phase: node.phase, real: node.real, imaginary: node.imaginary }))
      };
    }
    return {
      ...(projectId ? { projectId, shareUrl: shareUrlFor(baseUrl, projectId) } : {}),
      analysis: solution.analysis,
      frequency: solution.frequency,
      components: solution.components.map((item) => {
        const part = partById.get(item.id);
        return {
          ...item,
          label: part?.label || item.id,
          type: part?.type || '',
          name: TYPES[part?.type]?.name || part?.type || ''
        };
      }),
      nodes: solution.nodes.map((node) => ({
        node: node.node,
        index: node.index,
        voltage: node.voltage,
        phase: node.phase,
        real: node.real,
        imaginary: node.imaginary
      })),
      superposition: solution.superposition?.applicable ? {
        applicable: true,
        verified: solution.superposition.verified,
        method: solution.superposition.method,
        sources: solution.superposition.sources.map((item) => ({ label: item.label, type: item.type, value: item.value })),
        nodeContributions: solution.superposition.contributions.map((contribution) => ({
          source: contribution.sourceLabel,
          nodes: contribution.nodes.map((entry) => ({ node: `N${entry.index + 1}`, real: entry.real, imaginary: entry.imaginary, magnitude: Math.hypot(entry.real, entry.imaginary) }))
        })),
        componentCurrents: solution.superposition.contributions.map((contribution) => ({
          source: contribution.sourceLabel,
          components: contribution.components.map((item) => ({ id: item.id, current: item.current, currentReal: item.currentReal, currentImaginary: item.currentImaginary }))
        }))
      } : { applicable: false, reason: solution.superposition?.reason || 'Superposition needs two or more active independent sources.' },
      equations: solution.equations
    };
  }

  if (name === 'measure_multimeter') {
    let targetCircuit = args.circuit;
    if (args.projectId) targetCircuit = (await loadOwnedProject(store, args.projectId, owner)).circuit;
    if (!targetCircuit) throw new Error('Provide either projectId or circuit.');
    const analysis = (args.analysis === 'tran' ? 'dc' : args.analysis) || 'dc';
    const frequency = Number(args.frequency) || 1000;
    const mode = args.mode;
    if (mode === 'current') {
      const probe = resolveProbeSpec(targetCircuit, args.probeA, true);
      if (probe.kind === 'wire') {
        const measured = measureWireCurrent(targetCircuit, probe.wireId, probe.point, { analysis, frequency });
        if (measured.error) throw new Error(measured.error);
        return { mode: 'current', unit: 'A', current: measured.current, real: measured.real, imaginary: measured.imaginary, analysis };
      }
      const solution = simulateCircuit(targetCircuit, { analysis, frequency });
      const compResult = solution.components.find((item) => item.id === probe.componentId);
      if (!compResult) throw new Error('Probed component not found in solution.');
      if (probe.kind === 'pin') {
        const [re = 0, im = 0] = compResult.terminalCurrents?.[probe.pinIndex] || [0, 0];
        return {
          mode: 'current',
          unit: 'A',
          current: Math.hypot(re, im),
          real: re,
          imaginary: im,
          direction: re >= 0 ? 'entering_component' : 'leaving_component',
          analysis
        };
      }
      return {
        mode: 'current',
        unit: 'A',
        current: compResult.current,
        real: compResult.currentReal,
        imaginary: compResult.currentImaginary,
        phase: compResult.phase,
        analysis
      };
    }
    const probeA = resolveProbeSpec(targetCircuit, args.probeA, false);
    const probeB = resolveProbeSpec(targetCircuit, args.probeB, false);
    if (mode === 'resistance') {
      const measured = measureResistance(targetCircuit, probeA, probeB);
      if (measured.error) return { mode: 'resistance', unit: 'Ω', openCircuit: true, message: measured.error };
      return { mode: 'resistance', unit: 'Ω', resistance: measured.resistance };
    }
    if (mode === 'voltage') {
      const solution = simulateCircuit(targetCircuit, { analysis, frequency });
      const nodeFor = (probe) => probe.wireId
        ? solution.wireNodes.find((wire) => wire.wireId === probe.wireId)?.nodeIndex
        : solution.terminalNodes.find((term) => term.componentId === probe.componentId && term.pinIndex === probe.pinIndex)?.nodeIndex;
      const nodeA = solution.nodes.find((n) => n.index === nodeFor(probeA));
      const nodeB = solution.nodes.find((n) => n.index === nodeFor(probeB));
      if (!nodeA || !nodeB) throw new Error('A probe is not attached to a circuit node.');
      const dReal = nodeA.real - nodeB.real;
      const dImag = nodeA.imaginary - nodeB.imaginary;
      return {
        mode: 'voltage',
        unit: 'V',
        voltage: analysis === 'ac' ? Math.hypot(dReal, dImag) : dReal,
        phase: analysis === 'ac' ? Math.atan2(dImag, dReal) * 180 / Math.PI : 0,
        analysis
      };
    }
    throw new Error('mode must be voltage, current, or resistance.');
  }

  if (name === 'search') {
    const q = String(args.query || '').trim().toLowerCase();
    const projects = await store.projectList(owner);
    const matched = [];
    for (const proj of projects) {
      if (!q || proj.name.toLowerCase().includes(q) || proj.id.toLowerCase().includes(q)) {
        matched.push({ id: proj.id, title: proj.name, url: shareUrlFor(baseUrl, proj.id) });
        continue;
      }
      const full = await store.projectById(proj.id, owner);
      if (full && full.circuitJson.toLowerCase().includes(q)) {
        matched.push({ id: proj.id, title: proj.name, url: shareUrlFor(baseUrl, proj.id) });
      }
    }
    return { results: matched };
  }

  if (name === 'fetch') {
    const { project, circuit } = await loadOwnedProject(store, args.id, owner);
    return {
      id: project.id,
      title: project.name,
      url: shareUrlFor(baseUrl, project.id),
      text: JSON.stringify(summarizeProjectCircuit(baseUrl, project, circuit), null, 2),
      metadata: {
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        components: circuit.components.length,
        wires: circuit.wires.length
      }
    };
  }

  throw new Error(`Unknown MCP tool: ${name}`);
}

export async function dispatchMcpMessage(store, message, owner, requestProtocol, baseUrl) {
  if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return { jsonrpc: '2.0', error: { code: -32600, message: 'Invalid JSON-RPC request.' }, id: message?.id ?? null };
  }
  const { id, method } = message;
  const params = message.params && typeof message.params === 'object' ? message.params : {};
  if (id === undefined && method.startsWith('notifications/')) return null;
  try {
    let result;
    if (method === 'initialize') {
      const offered = params.protocolVersion;
      const supported = ['2025-03-26', '2025-06-18', '2025-11-25'];
      result = { protocolVersion: supported.includes(offered) ? offered : '2025-11-25', capabilities: { tools: {} }, serverInfo: { name: 'circuit-maker', version: '1.1.0' } };
    } else if (method === 'ping') result = {};
    else if (method === 'tools/list') result = { tools: mcpTools };
    else if (method === 'tools/call') {
      const value = await executeMcpTool(store, params.name, params.arguments || {}, owner, baseUrl);
      result = { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
    } else throw Object.assign(new Error(`Method not found: ${method}`), { code: -32601 });
    if (id === undefined) return null;
    return { jsonrpc: '2.0', id, result, protocol: method === 'initialize' ? result.protocolVersion : requestProtocol };
  } catch (error) {
    if (id === undefined) return null;
    return { jsonrpc: '2.0', id, error: { code: error.code || -32602, message: error.message || 'Tool execution failed.' }, protocol: requestProtocol };
  }
}
