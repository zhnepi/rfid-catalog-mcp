#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SNAPSHOT_URL = new URL('./catalog-snapshot.json', import.meta.url);
const SNAPSHOT = JSON.parse(readFileSync(SNAPSHOT_URL, 'utf8'));

const OHM_PER_KM = {
  '24': 84.22,
  '22': 52.95,
  '20': 33.31,
  '18': 20.95,
  '16': 13.17,
  '14': 8.286,
};

const READER_INFO = {
  'CR-190': { iface: 'Wiegand 26/34', note: 'Dual-frequency / EM / MIFARE standard wall reader' },
  'CR-200': { iface: 'Wiegand 26/34/66', note: '86 mm touch keypad + RFID card reader' },
  'CR-170': { iface: 'Wiegand', note: 'Narrow mullion reader for aluminum door frames' },
  'CR-300': { iface: 'OSDP RS485 / Wiegand + BLE', note: 'Metal dual-frequency OSDP/Wiegand reader with BLE' },
  'QC-170': { iface: 'OSDP RS485 / Wiegand', note: 'Ultra-thin metal QR + 125 kHz / 13.56 MHz + BLE reader' },
};

const CREDENTIAL_NAMES = {
  'CA-170': '13.56 MHz Classic 1K-Compatible Smart Card',
  'CA-160': '125 kHz EM4100 / TK4100 Read-Only ID Card',
  'CA-110': 'ABS RFID Key Fob, 125 kHz / 13.56 MHz',
  'CA-190': 'SUS304 Metal RFID Key Fob (DESFire EV3 / EM)',
};

function productText(p) {
  const specs = (p.keySpecs || []).map((s) => `${s.label} ${s.value}`).join(' ');
  const vars = (p.variants || []).map((v) => `${v.sku || ''} ${v.description || ''}`).join(' ');
  return `${p.sku} ${p.name} ${p.category} ${p.subcategory} ${p.summary} ${specs} ${vars}`.toLowerCase();
}

export function searchCatalog({
  query = '',
  category = '',
  frequency = '',
  interfaceType = '',
  limit = 10,
} = {}) {
  const maxItems = Math.max(1, Math.min(25, Number(limit) || 10));
  const tokens = String(query || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const cat = String(category || '').toLowerCase().trim();
  const freq = String(frequency || '').toLowerCase().trim();
  const iface = String(interfaceType || '').toLowerCase().trim();

  const scored = [];
  for (const p of SNAPSHOT.products) {
    if (cat && !String(p.category || '').toLowerCase().includes(cat) && !String(p.subcategory || '').toLowerCase().includes(cat)) {
      continue;
    }
    const blob = productText(p);
    if (freq && !blob.includes(freq)) continue;
    if (iface && !blob.includes(iface)) continue;

    let score = tokens.length === 0 ? 1 : 0;
    for (const tok of tokens) {
      if (String(p.sku || '').toLowerCase() === tok) score += 20;
      else if (String(p.sku || '').toLowerCase().includes(tok)) score += 10;
      if (String(p.name || '').toLowerCase().includes(tok)) score += 6;
      if (String(p.summary || '').toLowerCase().includes(tok)) score += 3;
      if (blob.includes(tok)) score += 2;
    }
    if (tokens.length > 0 && score === 0) continue;
    scored.push({ score, p });
  }

  scored.sort((a, b) => b.score - a.score || String(a.p.sku).localeCompare(String(b.p.sku)));
  const matches = scored.slice(0, maxItems).map(({ p }) => ({
    sku: p.sku,
    name: p.name,
    category: p.category,
    subcategory: p.subcategory,
    summary: p.summary,
    keySpecs: p.keySpecs,
    url: p.url,
    ...(p.cadDxfUrl ? { cadDxfUrl: p.cadDxfUrl } : {}),
  }));

  return {
    brand: SNAPSHOT.brand,
    totalMatched: scored.length,
    returned: matches.length,
    sampleKitsUrl: SNAPSHOT.sampleKitsPage,
    inquiryUrl: SNAPSHOT.inquiryPage,
    matches,
  };
}

export function getSkuDetails({ sku } = {}) {
  const target = String(sku || '').trim().toUpperCase();
  if (!target) {
    return { found: false, error: 'Missing required parameter: sku' };
  }
  const found = SNAPSHOT.products.find((p) => String(p.sku).toUpperCase() === target);
  if (!found) {
    return {
      found: false,
      sku: target,
      error: `SKU "${target}" was not found in the ValenID catalog.`,
      catalogUrl: SNAPSHOT.url,
    };
  }
  return {
    found: true,
    ...found,
    sampleKitsUrl: SNAPSHOT.sampleKitsPage,
    inquiryUrl: `${SNAPSHOT.inquiryPage}?sku=${encodeURIComponent(found.sku)}`,
    disclaimer: SNAPSHOT.disclaimer,
  };
}

export function buildDoorAccessBom({
  doors = 4,
  doorType = 'outward-single',
  entryMode = 'rex-indoor',
  readerModel = 'CR-190',
  includeController = true,
  credentialQty = 100,
  credentialModel = 'CA-170',
  includeUsbReader = true,
  includeDoorClosers = false,
} = {}) {
  const doorCount = Math.max(1, Math.min(100, Math.round(Number(doors) || 1)));
  const readerSku = READER_INFO[String(readerModel || '').toUpperCase()] ? String(readerModel).toUpperCase() : 'CR-190';
  const credSku = CREDENTIAL_NAMES[String(credentialModel || '').toUpperCase()] ? String(credentialModel).toUpperCase() : 'CA-170';
  const credCount = Math.max(0, Math.round(Number(credentialQty) || 0));

  const bySku = new Map(SNAPSHOT.products.map((p) => [p.sku, p]));
  const items = [];
  const addItem = (sku, qty, role) => {
    if (qty <= 0) return;
    const prod = bySku.get(sku);
    items.push({
      sku,
      qty,
      role,
      name: prod ? prod.name : sku,
      url: prod ? prod.url : SNAPSHOT.url,
      ...(prod?.cadDxfUrl ? { cadDxfUrl: prod.cadDxfUrl } : {}),
    });
  };

  // 1. Readers & Exit buttons
  const readersPerDoor = entryMode === 'card-both' ? 2 : 1;
  const exitSku = entryMode === 'rex-ip67' ? 'XB-130' : 'XB-120';
  const exitPerDoor = entryMode === 'card-both' ? 0 : 1;
  addItem(readerSku, doorCount * readersPerDoor, `Door reader (${READER_INFO[readerSku].iface})`);
  if (exitPerDoor > 0) addItem(exitSku, doorCount * exitPerDoor, 'Touchless infrared exit button');

  // 2. Controller (NC-110 supports 1 or 2 Wiegand doors per board)
  const controllerQty = includeController ? Math.ceil(doorCount / 2) : 0;
  if (controllerQty > 0) {
    addItem('NC-110', controllerQty, 'TCP/IP & RS485 controller board (2 doors/board Wiegand inputs)');
  }

  // 3. Electric lock + bracket
  let lockSku = 'EL-190';
  let bracketSku = 'EL-160';
  let bracketsPerDoor = 1;
  let lockAmpsEach = 0.5;
  let leafFactor = 1;
  if (doorType === 'inward-single') {
    bracketSku = 'EL-140';
  } else if (doorType === 'glass-frameless') {
    bracketSku = 'EL-150';
  } else if (doorType === 'double-inward') {
    lockSku = 'EL-180';
    bracketSku = 'EL-140';
    bracketsPerDoor = 2;
    lockAmpsEach = 0.8;
    leafFactor = 2;
  } else if (doorType === 'dropbolt-glass') {
    lockSku = 'EB-120';
    bracketSku = 'EB-130';
    lockAmpsEach = 0.9;
  }
  addItem(lockSku, doorCount, 'Primary electric door lock (12V/24V nominal)');
  addItem(bracketSku, doorCount * bracketsPerDoor, 'Door frame mounting bracket');

  if (includeDoorClosers) {
    addItem('CL-110', doorCount * leafFactor, 'Hydraulic door closer (EN Size 4, up to 80 kg)');
  }

  // 4. Power supply sizing (12 V DC with 1.3x margin)
  const estimatedPeakAmps12V = Number(
    (doorCount * lockAmpsEach + doorCount * readersPerDoor * 0.18 + doorCount * exitPerDoor * 0.08 + controllerQty * 0.5).toFixed(2),
  );
  const recommendedAmps12V = Number((estimatedPeakAmps12V * 1.3).toFixed(2));
  if (recommendedAmps12V <= 2.4) {
    addItem('PW-120', 1, '12V 3A linear access control power supply');
  } else if (recommendedAmps12V <= 4.0) {
    addItem('PW-110', 1, '12V 5A linear access control power supply');
  } else {
    const psuQty = Math.ceil(recommendedAmps12V / 5);
    addItem('PW-130', psuQty, '12V 5A/10A enclosed PSU box with battery compartment');
  }

  // 5. Credentials & USB enrollment reader
  if (credCount > 0) addItem(credSku, credCount, 'User RFID credentials');
  if (includeUsbReader) addItem('PC-130', 1, 'USB desktop card enrollment reader');

  const notes = [];
  if (controllerQty > 0 && (readerSku === 'CR-300' || readerSku === 'QC-170')) {
    notes.push(
      'NC-110 reader inputs are Wiegand (its RS485 port is a host link, not an OSDP reader port). Use Wiegand mode with NC-110 or set includeController=false for a third-party SIA OSDP panel.',
    );
  }
  if (controllerQty > 0) {
    notes.push(
      'Confirm NC-110 board-only vs enclosed-cabinet scope and NC-110-1D / NC-110-2D split when requesting the quotation.',
    );
  }

  return {
    doors: doorCount,
    doorType,
    entryMode,
    readerModel: readerSku,
    powerEstimate12V: {
      peakLoadAmps: estimatedPeakAmps12V,
      recommendedSupplyAmpsWithMargin: recommendedAmps12V,
    },
    notes,
    bomBuilderUrl: SNAPSHOT.doorBomBuilderPage,
    inquiryUrl: SNAPSHOT.inquiryPage,
    items,
  };
}

export function calculateVoltageDrop({
  supplyVolts = 12,
  minVolts = 11.4,
  oneWayMeters = 50,
  awg = '22',
  loadMa = 200,
  parallelPairs = false,
} = {}) {
  const supply = Number(supplyVolts);
  const minV = Number(minVolts);
  const meters = Number(oneWayMeters);
  const ma = Number(loadMa);
  const gaugeKey = String(awg || '22').trim();
  const ohmPerKm = OHM_PER_KM[gaugeKey];

  if (!ohmPerKm) {
    return { error: `Unsupported AWG "${gaugeKey}". Supported gauges: 24, 22, 20, 18, 16, 14.` };
  }
  if (![supply, minV, meters, ma].every((n) => Number.isFinite(n) && n > 0)) {
    return { error: 'supplyVolts, minVolts, oneWayMeters and loadMa must all be positive numbers.' };
  }

  const loopOhms = (2 * (meters / 1000) * ohmPerKm) / (parallelPairs ? 2 : 1);
  const dropVolts = (ma / 1000) * loopOhms;
  const voltageAtDoor = Math.max(0, supply - dropVolts);
  const pass = voltageAtDoor >= minV;

  return {
    supplyVolts: supply,
    minRequiredVolts: minV,
    oneWayMeters: meters,
    awg: gaugeKey,
    loadMa: ma,
    parallelPairs: Boolean(parallelPairs),
    loopResistanceOhms: Number(loopOhms.toFixed(3)),
    voltageDropVolts: Number(dropVolts.toFixed(3)),
    voltageDropPercent: Number(((dropVolts / supply) * 100).toFixed(2)),
    voltageAtDoorVolts: Number(voltageAtDoor.toFixed(3)),
    pass,
    ...(meters > 150 ? { dataWarning: 'Wiegand data is typically limited to ~150 m; consider OSDP (RS-485) for longer runs.' } : {}),
    calculatorUrl: SNAPSHOT.cableDropCalculatorPage,
  };
}

const MCP_TOOLS = [
  {
    name: 'search_rfid_hardware',
    description: 'Search 190+ ValenID RFID readers, embedded OEM modules, UHF tags, credentials, controllers, and access accessories.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Free-text search terms (e.g., "on-metal printable", "3.3v uart", "osdp qr")' },
        category: { type: 'string', description: 'Optional category slug filter (e.g., rfid-tags, rfid-reader-modules, access-control-readers)' },
        frequency: { type: 'string', description: 'Optional frequency filter (e.g., 13.56, 125, uhf, 865, 902)' },
        interfaceType: { type: 'string', description: 'Optional interface filter (e.g., uart, usb, wiegand, osdp, rs485)' },
        limit: { type: 'number', description: 'Max items to return (1-25, default 10)' },
      },
    },
  },
  {
    name: 'get_sku_details',
    description: 'Get full technical specs, configuration variants, product URL, and 1:1 mm CAD DXF link (when available) for an exact ValenID SKU.',
    inputSchema: {
      type: 'object',
      required: ['sku'],
      properties: {
        sku: { type: 'string', description: 'Exact catalog SKU, e.g. HF-240, CR-300, OM-110, NC-110' },
      },
    },
  },
  {
    name: 'build_door_access_bom',
    description: 'Calculate a complete multi-door access control hardware BOM (readers, controllers, locks, brackets, exit buttons, 12 V PSUs, and credentials).',
    inputSchema: {
      type: 'object',
      required: ['doors'],
      properties: {
        doors: { type: 'number', description: 'Number of controlled doors (1-100)' },
        doorType: { type: 'string', enum: ['outward-single', 'inward-single', 'glass-frameless', 'double-inward', 'dropbolt-glass'] },
        entryMode: { type: 'string', enum: ['rex-indoor', 'rex-ip67', 'card-both'] },
        readerModel: { type: 'string', enum: ['CR-190', 'CR-200', 'CR-170', 'CR-300', 'QC-170'] },
        includeController: { type: 'boolean' },
        credentialQty: { type: 'number' },
        credentialModel: { type: 'string', enum: ['CA-170', 'CA-160', 'CA-110', 'CA-190'] },
        includeUsbReader: { type: 'boolean' },
        includeDoorClosers: { type: 'boolean' },
      },
    },
  },
  {
    name: 'calculate_wiegand_voltage_drop',
    description: 'Calculate DC round-trip cable voltage drop across 24-14 AWG copper wire for 12 V or 24 V readers and magnetic locks.',
    inputSchema: {
      type: 'object',
      required: ['oneWayMeters', 'awg', 'loadMa'],
      properties: {
        supplyVolts: { type: 'number', description: 'Nominal supply voltage in V DC (default 12)' },
        minVolts: { type: 'number', description: 'Minimum required voltage at door in V DC (default 11.4)' },
        oneWayMeters: { type: 'number', description: 'One-way cable distance in meters' },
        awg: { type: 'string', enum: ['24', '22', '20', '18', '16', '14'] },
        loadMa: { type: 'number', description: 'Peak current draw in milliamps (mA)' },
        parallelPairs: { type: 'boolean', description: 'Whether two power conductor pairs are paralleled' },
      },
    },
  },
];

export function handleJsonRpcRequest(msg) {
  if (!msg || typeof msg !== 'object') return null;
  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== null && msg.id !== undefined;
  const method = msg.method || '';

  if (!hasId || method.startsWith('notifications/')) {
    return null;
  }

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'valenid-rfid-catalog-mcp', version: '1.0.0' },
        capabilities: { tools: {} },
      },
    };
  }

  if (method === 'ping') {
    return { jsonrpc: '2.0', id: msg.id, result: {} };
  }

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id: msg.id, result: { tools: MCP_TOOLS } };
  }

  if (method === 'tools/call') {
    const name = msg.params?.name;
    const args = msg.params?.arguments || {};
    let data;
    if (name === 'search_rfid_hardware') data = searchCatalog(args);
    else if (name === 'get_sku_details') data = getSkuDetails(args);
    else if (name === 'build_door_access_bom') data = buildDoorAccessBom(args);
    else if (name === 'calculate_wiegand_voltage_drop') data = calculateVoltageDrop(args);
    else {
      return {
        jsonrpc: '2.0',
        id: msg.id,
        error: { code: -32601, message: `Unknown tool: ${name}` },
      };
    }
    return {
      jsonrpc: '2.0',
      id: msg.id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
      },
    };
  }

  return {
    jsonrpc: '2.0',
    id: msg.id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

function runStdioServer() {
  let buffer = Buffer.alloc(0);

  const sendMessage = (payload, useContentLength) => {
    const json = JSON.stringify(payload);
    if (useContentLength) {
      const byteLen = Buffer.byteLength(json, 'utf8');
      process.stdout.write(`Content-Length: ${byteLen}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  };

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length > 0) {
      const textStart = buffer.slice(0, Math.min(32, buffer.length)).toString('utf8');
      if (textStart.startsWith('Content-Length:')) {
        const headerEnd = buffer.indexOf('\r\n\r\n');
        if (headerEnd === -1) return;
        const headers = buffer.slice(0, headerEnd).toString('utf8');
        const m = headers.match(/Content-Length:\s*(\d+)/i);
        if (!m) {
          buffer = Buffer.alloc(0);
          return;
        }
        const len = Number(m[1]);
        const bodyStart = headerEnd + 4;
        if (buffer.length < bodyStart + len) return;
        const body = buffer.slice(bodyStart, bodyStart + len).toString('utf8');
        buffer = buffer.slice(bodyStart + len);
        try {
          const resp = handleJsonRpcRequest(JSON.parse(body));
          if (resp) sendMessage(resp, true);
        } catch { /* ignore malformed frame */ }
      } else {
        const nl = buffer.indexOf('\n');
        if (nl === -1) return;
        const line = buffer.slice(0, nl).toString('utf8').trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        try {
          const resp = handleJsonRpcRequest(JSON.parse(line));
          if (resp) sendMessage(resp, false);
        } catch { /* ignore malformed line */ }
      }
    }
  });
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'search') {
    console.log(JSON.stringify(searchCatalog({ query: rest.join(' ') }), null, 2));
  } else if (cmd === 'sku') {
    console.log(JSON.stringify(getSkuDetails({ sku: rest[0] }), null, 2));
  } else if (cmd === 'bom') {
    console.log(JSON.stringify(buildDoorAccessBom({ doors: Number(rest[0] || 4) }), null, 2));
  } else if (cmd === 'vdrop') {
    console.log(
      JSON.stringify(
        calculateVoltageDrop({
          oneWayMeters: Number(rest[0] || 50),
          awg: rest[1] || '22',
          loadMa: Number(rest[2] || 200),
        }),
        null,
        2,
      ),
    );
  } else {
    runStdioServer();
  }
}
