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

const VALID_TYPES = new Set([
  "ipv4", "ipv6", "domain", "url", "email",
  "md5", "sha1", "sha256", "sha512",
  "cve", "registry_key", "file_path", "mac_address", "asn",
]);

const VALID_TLP = new Set(["TLP:WHITE", "TLP:GREEN", "TLP:AMBER", "TLP:RED"]);

export async function extractIocs(text: string, filename: string): Promise<ExtractedIoc[]> {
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
      parsed = JSON.parse(match[0]);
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
    if (!VALID_TYPES.has(String(obj.type))) continue;
    if (typeof obj.value !== "string" || !obj.value.trim()) continue;

    results.push({
      type: obj.type as InsertIoc["type"],
      value: String(obj.value).trim(),
      context: typeof obj.context === "string" ? obj.context.slice(0, 200) : undefined,
      confidence: typeof obj.confidence === "number" ? Math.max(0, Math.min(100, Math.round(obj.confidence))) : undefined,
      tlp: VALID_TLP.has(String(obj.tlp)) ? (obj.tlp as InsertIoc["tlp"]) : "TLP:WHITE",
    });
  }

  return results;
}
