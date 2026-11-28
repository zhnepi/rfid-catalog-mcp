import test from 'node:test';
import assert from 'node:assert/strict';
import {
  searchCatalog,
  getSkuDetails,
  buildDoorAccessBom,
  calculateVoltageDrop,
  handleJsonRpcRequest,
} from './index.mjs';

test('searchCatalog finds printable on-metal UHF labels such as OM-110 or OM-130', () => {
  const res = searchCatalog({ query: 'on-metal printable', limit: 5 });
  assert.ok(res.returned >= 2);
  const skus = res.matches.map((m) => m.sku);
  assert.ok(skus.includes('OM-110') || skus.includes('OM-130'));
});

test('getSkuDetails returns HF-240 with CAD DXF URL and product link', () => {
  const res = getSkuDetails({ sku: 'hf-240' });
  assert.equal(res.found, true);
  assert.equal(res.sku, 'HF-240');
  assert.equal(res.cadDxfUrl, 'https://valenid.com/cad/hf-240.dxf');
  assert.match(res.url, /^https:\/\/valenid\.com\/products\//);
});

test('buildDoorAccessBom sizes a 4-door access BOM with 12V PSU and NC-110 note when OSDP reader chosen', () => {
  const res = buildDoorAccessBom({ doors: 4, readerModel: 'CR-300', includeController: true });
  assert.equal(res.doors, 4);
  const bySku = new Map(res.items.map((i) => [i.sku, i]));
  assert.equal(bySku.get('CR-300').qty, 4);
  assert.equal(bySku.get('NC-110').qty, 2);
  assert.equal(bySku.get('EL-190').qty, 4);
  assert.ok(res.notes.some((n) => n.includes('Wiegand')));
});

test('calculateVoltageDrop computes pass/fail and Wiegand >150m warning accurately', () => {
  const longRun = calculateVoltageDrop({ supplyVolts: 12, minVolts: 11.4, oneWayMeters: 160, awg: '24', loadMa: 200 });
  assert.equal(longRun.pass, false);
  assert.ok(longRun.voltageAtDoorVolts < 11.4);
  assert.match(longRun.dataWarning, /150 m/);

  const goodRun = calculateVoltageDrop({ supplyVolts: 12, minVolts: 11.4, oneWayMeters: 20, awg: '18', loadMa: 200 });
  assert.equal(goodRun.pass, true);
  assert.equal(goodRun.dataWarning, undefined);
});

test('handleJsonRpcRequest supports MCP initialize, tools/list, tools/call and ignores notifications', () => {
  const init = handleJsonRpcRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  assert.equal(init.result.protocolVersion, '2024-11-05');
  assert.equal(init.result.serverInfo.name, 'valenid-rfid-catalog-mcp');

  const notif = handleJsonRpcRequest({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(notif, null);

  const list = handleJsonRpcRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.equal(list.result.tools.length, 4);

  const call = handleJsonRpcRequest({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: { name: 'get_sku_details', arguments: { sku: 'CR-190' } },
  });
  const parsed = JSON.parse(call.result.content[0].text);
  assert.equal(parsed.sku, 'CR-190');
  assert.equal(parsed.cadDxfUrl, 'https://valenid.com/cad/cr-190.dxf');
});
