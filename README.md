# rfid-catalog-mcp

Zero-dependency **Model Context Protocol (MCP) server** and CLI giving AI coding & procurement assistants structured access to **190+ RFID & access-control hardware SKUs**, **1:1 mm 2D CAD DXF footprints**, a **multi-door access BOM builder**, and a **Wiegand / maglock cable voltage-drop calculator**.

## Tools Exposed

1. **`search_rfid_hardware`** — Search readers, embedded OEM UART/CCID modules, UHF on-metal tags, controllers, and credentials by keyword, category, frequency, or interface (`Wiegand`, `OSDP`, `UART`, `USB`).
2. **`get_sku_details`** — Fetch technical key specs, configuration variants, product URLs, and direct 1:1 mm AutoCAD R12 `.dxf` links (`HF-240`, `CR-190`, `CR-300`, `QC-170`, `OM-110`, etc.).
3. **`build_door_access_bom`** — Size a complete 1–100 door access-control BOM (readers, controllers, maglocks/drop bolts, L/ZL/U brackets, touchless exit buttons, 12 V PSUs, and user credentials).
4. **`calculate_wiegand_voltage_drop`** — Check round-trip copper resistance and voltage at the door across 24–14 AWG runs before pulling cable.

## Setup in AI Clients

### Claude Code
```bash
claude mcp add valenid-rfid -- npx -y github:zhnepi/rfid-catalog-mcp
```

### Claude Desktop (`claude_desktop_config.json`)
```json
{
  "mcpServers": {
    "valenid-rfid": {
      "command": "npx",
      "args": ["-y", "github:zhnepi/rfid-catalog-mcp"]
    }
  }
}
```

### Cursor (`.cursor/mcp.json`)
```json
{
  "mcpServers": {
    "valenid-rfid": {
      "command": "npx",
      "args": ["-y", "github:zhnepi/rfid-catalog-mcp"]
    }
  }
}
```

## Quick CLI Usage (No MCP Client Needed)

```bash
npx -y github:zhnepi/rfid-catalog-mcp search "on-metal printable"
npx -y github:zhnepi/rfid-catalog-mcp sku HF-240
npx -y github:zhnepi/rfid-catalog-mcp bom 4
npx -y github:zhnepi/rfid-catalog-mcp vdrop 80 22 200
```

## Live Browser Tools & Hardware Catalog

- **[Door Access Control BOM Builder](https://valenid.com/tools/door-bom-builder/)**
- **[Online RFID Card Number & USB Debugger](https://valenid.com/tools/rfid-debugger/)**
- **[Wiegand & OSDP Cable Voltage Drop Calculator](https://valenid.com/tools/cable-drop-calculator/)**
- **[1:1 mm 2D CAD DXF Outer Envelopes](https://valenid.com/cad-envelopes/)**
- **[Bench Evaluation Sample Kits](https://valenid.com/sample-kits/)**
- **[Machine-Readable Catalog JSON](https://valenid.com/catalog.json)**

## License

MIT
