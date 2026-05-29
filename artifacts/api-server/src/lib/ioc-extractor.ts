import { gemini } from "./gemini";
import { logger } from "./logger";
import type { InsertIoc } from "@workspace/db";

const SYSTEM_PROMPT = `You are a cybersecurity threat intelligence analyst specializing in extracting Indicators of Compromise (IOCs) from documents.

Extract ALL IOCs from the provided text. For each IOC, return a JSON array with objects containing:
- type: one of [ipv4, ipv6, domain, url, email, md5, sha1, sha256, sha512, cve, registry_key, file_path, mac_address, asn]
- value: the exact IOC value as found
- context: a brief 1-sentence description of where/how this IOC appears in the text (max 200 chars)
- confidence: integer 0-100 representing your confidence this is a genuine IOC (not a benign example or false positive)
- tlp: one of [TLP:WHITE, TLP:GREEN, TLP:AMBER, TLP:RED] — infer from context; default to TLP:WHITE if unclear

IOC type detection rules:
- ipv4: IPv4 addresses (e.g., 192.168.1.1) — exclude RFC 1918 private ranges and loopback ONLY if clearly benign examples
- ipv6: IPv6 addresses
- domain: Fully qualified domain names (e.g., evil.example.com) — exclude clearly benign domains unless context indicates malicious
- url: Full URLs with protocol (http://, https://, ftp://)
- email: Email addresses
- md5: 32-char hex strings
- sha1: 40-char hex strings
- sha256: 64-char hex strings
- sha512: 128-char hex strings
- cve: CVE identifiers (CVE-YYYY-NNNNN)
- registry_key: Windows registry keys (HKEY_* paths)
- file_path: File system paths
- mac_address: MAC addresses
- asn: Autonomous System Numbers (AS + number)

Return ONLY a valid JSON array. No markdown, no explanation. Empty array if no IOCs found.`;

export interface ExtractedIoc {
  type: InsertIoc["type"];
  value: string;
  context?: string;
  confidence?: number;
  tlp?: InsertIoc["tlp"];
}

const VALID_TYPES = new Set<InsertIoc["type"]>([
  "ipv4", "ipv6", "domain", "url", "email",
  "md5", "sha1", "sha256", "sha512",
  "cve", "registry_key", "file_path", "mac_address", "asn",
]);

const VALID_TLP = new Set(["TLP:WHITE", "TLP:GREEN", "TLP:AMBER", "TLP:RED"]);

// Map common CSV "Indicator Type" label variants to our canonical IOC types
const CSV_TYPE_MAP: Partial<Record<string, InsertIoc["type"]>> = {
  md5: "md5",
  sha1: "sha1",
  sha256: "sha256",
  sha512: "sha512",
  url: "url",
  uri: "url",
  domain: "domain",
  hostname: "domain",
  fqdn: "domain",
  ip: "ipv4",
  ipv4: "ipv4",
  "ip address": "ipv4",
  ipv6: "ipv6",
  email: "email",
  "email address": "email",
  cve: "cve",
  "registry key": "registry_key",
  "registry_key": "registry_key",
  registry: "registry_key",
  filepath: "file_path",
  "file path": "file_path",
  "file_path": "file_path",
  filename: "file_path",
  mac: "mac_address",
  "mac address": "mac_address",
  "mac_address": "mac_address",
  asn: "asn",
};

/** Parse a single CSV line respecting RFC-4180 double-quote escaping. */
function parseCSVRow(line: string): string[] {
  const result: string[] = [];
  let inQuotes = false;
  let current = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

/**
 * Try to parse a structured IOC CSV (one that has explicit Indicator Value /
 * Indicator Type columns). Returns the parsed IOCs, or null if the CSV does
 * not match the expected shape — in which case the caller falls back to Gemini.
 */
function tryParseStructuredIocCsv(text: string): ExtractedIoc[] | null {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return null;

  const headers = parseCSVRow(lines[0]).map((h) =>
    h.trim().replace(/^\uFEFF/, "").toLowerCase()
  );

  const valueIdx = headers.findIndex((h) =>
    ["indicator value", "value", "ioc", "indicator", "ioc value"].includes(h)
  );
  const typeIdx = headers.findIndex((h) =>
    ["indicator type", "type", "ioc type", "indicator_type"].includes(h)
  );

  if (valueIdx === -1 || typeIdx === -1) return null;

  // Optional enrichment columns
  const assocIdx = headers.findIndex((h) =>
    ["associations", "association", "tags", "malware family", "threat"].includes(h)
  );
  const tlpIdx = headers.findIndex((h) => h === "tlp");

  const iocs: ExtractedIoc[] = [];

  for (const line of lines.slice(1)) {
    if (!line.trim()) continue;
    const cols = parseCSVRow(line);
    const value = cols[valueIdx]?.trim();
    const typeRaw = cols[typeIdx]?.trim().toLowerCase();
    if (!value || !typeRaw) continue;

    const mappedType = CSV_TYPE_MAP[typeRaw];
    if (!mappedType) continue;

    const assoc = assocIdx >= 0 ? cols[assocIdx]?.trim() : undefined;
    const context = assoc
      ? `Associated with: ${assoc}`.slice(0, 200)
      : undefined;

    const tlpRaw = tlpIdx >= 0
      ? cols[tlpIdx]?.trim().toUpperCase()
      : undefined;
    const tlp = (tlpRaw && VALID_TLP.has(tlpRaw)
      ? tlpRaw
      : "TLP:WHITE") as InsertIoc["tlp"];

    iocs.push({ type: mappedType, value, context, confidence: 90, tlp });
  }

  return iocs.length > 0 ? iocs : null;
}

export async function extractIocs(text: string, filename: string): Promise<ExtractedIoc[]> {
  // For CSV files with explicit Indicator Value / Indicator Type columns, parse
  // directly — no LLM needed and avoids output-token limits on large files.
  if (/\.csv$/i.test(filename)) {
    const direct = tryParseStructuredIocCsv(text);
    if (direct !== null) {
      logger.info(
        { filename, iocCount: direct.length },
        "Structured IOC CSV parsed directly (bypassing LLM)"
      );
      return direct;
    }
  }

  // General extraction via Gemini for unstructured documents
  const truncated = text.slice(0, 120000); // ~30k tokens max

  const model = gemini.getGenerativeModel({
    model: "gemini-2.5-flash",
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: {
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
    },
  });

  const result = await model.generateContent(
    `Extract all IOCs from the following document (filename: ${filename}):\n\n${truncated}`
  );

  const raw = result.response.text();
  logger.info({ raw: raw.slice(0, 500) }, "Raw Gemini response");

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    const match = raw.match(/\[[\s\S]*\]/);
    if (match) {
      try { parsed = JSON.parse(match[0]); } catch { parsed = []; }
    } else {
      logger.warn({ raw: raw.slice(0, 500) }, "Failed to parse Gemini response as JSON");
      return [];
    }
  }

  // Handle both { iocs: [...] } and [...] formats
  const arr = Array.isArray(parsed)
    ? parsed
    : (parsed as Record<string, unknown>).iocs
      ?? (parsed as Record<string, unknown>).indicators
      ?? [];

  if (!Array.isArray(arr)) return [];

  const results: ExtractedIoc[] = [];
  for (const item of arr) {
    if (typeof item !== "object" || item === null) continue;
    const obj = item as Record<string, unknown>;
    if (!VALID_TYPES.has(String(obj.type) as InsertIoc["type"])) continue;
    if (typeof obj.value !== "string" || !obj.value.trim()) continue;

    results.push({
      type: obj.type as InsertIoc["type"],
      value: String(obj.value).trim(),
      context: typeof obj.context === "string" ? obj.context.slice(0, 200) : undefined,
      confidence: typeof obj.confidence === "number"
        ? Math.max(0, Math.min(100, Math.round(obj.confidence)))
        : undefined,
      tlp: VALID_TLP.has(String(obj.tlp))
        ? (obj.tlp as InsertIoc["tlp"])
        : "TLP:WHITE",
    });
  }

  return results;
}
