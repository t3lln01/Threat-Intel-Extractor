import { randomUUID } from "crypto";
import type { Ioc } from "@workspace/db";

type StixObject = Record<string, unknown>;

const IOC_TYPE_TO_STIX: Record<string, { type: string; subtype?: string }> = {
  ipv4: { type: "indicator", subtype: "ipv4-addr" },
  ipv6: { type: "indicator", subtype: "ipv6-addr" },
  domain: { type: "indicator", subtype: "domain-name" },
  url: { type: "indicator", subtype: "url" },
  email: { type: "indicator", subtype: "email-addr" },
  md5: { type: "indicator", subtype: "file:hashes.MD5" },
  sha1: { type: "indicator", subtype: "file:hashes.'SHA-1'" },
  sha256: { type: "indicator", subtype: "file:hashes.'SHA-256'" },
  sha512: { type: "indicator", subtype: "file:hashes.'SHA-512'" },
  cve: { type: "vulnerability" },
  registry_key: { type: "indicator", subtype: "windows-registry-key" },
  file_path: { type: "indicator", subtype: "file" },
  mac_address: { type: "indicator", subtype: "mac-addr" },
  asn: { type: "indicator", subtype: "autonomous-system" },
};

const TLP_MARKING_IDS: Record<string, string> = {
  "TLP:WHITE": "marking-definition--613f2e26-407d-48c7-9eca-b8e91df99dc9",
  "TLP:GREEN": "marking-definition--34098fce-860f-48ae-8e50-ebd3cc5e41da",
  "TLP:AMBER": "marking-definition--f88d31f6-486f-44da-b317-01333bde0b82",
  "TLP:RED": "marking-definition--5e57c739-391a-4eb3-b6be-7d15ca92d5ed",
};

function makePattern(iocType: string, value: string): string {
  switch (iocType) {
    case "ipv4":
      return `[ipv4-addr:value = '${value}']`;
    case "ipv6":
      return `[ipv6-addr:value = '${value}']`;
    case "domain":
      return `[domain-name:value = '${value}']`;
    case "url":
      return `[url:value = '${value}']`;
    case "email":
      return `[email-addr:value = '${value}']`;
    case "md5":
      return `[file:hashes.MD5 = '${value}']`;
    case "sha1":
      return `[file:hashes.'SHA-1' = '${value}']`;
    case "sha256":
      return `[file:hashes.'SHA-256' = '${value}']`;
    case "sha512":
      return `[file:hashes.'SHA-512' = '${value}']`;
    case "registry_key":
      return `[windows-registry-key:key = '${value}']`;
    case "file_path":
      return `[file:name = '${value}']`;
    case "mac_address":
      return `[mac-addr:value = '${value}']`;
    case "asn":
      return `[autonomous-system:number = ${parseInt(value.replace(/^AS/i, ""), 10) || 0}]`;
    default:
      return `[artifact:payload_bin = '${value}']`;
  }
}

export function buildStixBundle(jobId: number, filename: string, iocs: Ioc[]): StixObject {
  const now = new Date().toISOString();
  const bundleId = `bundle--${randomUUID()}`;
  const reportId = `report--${randomUUID()}`;

  const tlpMarkings = new Set<string>();
  for (const ioc of iocs) {
    if (ioc.tlp && TLP_MARKING_IDS[ioc.tlp]) {
      tlpMarkings.add(ioc.tlp);
    }
  }

  const markingDefinitions: StixObject[] = [];
  for (const tlp of tlpMarkings) {
    markingDefinitions.push({
      type: "marking-definition",
      spec_version: "2.1",
      id: TLP_MARKING_IDS[tlp],
      created: "2017-01-20T00:00:00.000Z",
      definition_type: "tlp",
      definition: { tlp: tlp.replace("TLP:", "").toLowerCase() },
    });
  }

  const stixObjects: StixObject[] = [];
  const objectRefs: string[] = [];

  for (const ioc of iocs) {
    const mapping = IOC_TYPE_TO_STIX[ioc.type];
    if (!mapping) continue;

    const objId = `${mapping.type}--${randomUUID()}`;
    objectRefs.push(objId);

    const baseProps: StixObject = {
      spec_version: "2.1",
      id: objId,
      created: ioc.createdAt instanceof Date ? ioc.createdAt.toISOString() : new Date(ioc.createdAt).toISOString(),
      modified: ioc.createdAt instanceof Date ? ioc.createdAt.toISOString() : new Date(ioc.createdAt).toISOString(),
    };

    if (ioc.tlp && TLP_MARKING_IDS[ioc.tlp]) {
      (baseProps as Record<string, unknown>).object_marking_refs = [TLP_MARKING_IDS[ioc.tlp]];
    }

    if (ioc.confidence != null) {
      (baseProps as Record<string, unknown>).confidence = ioc.confidence;
    }

    if (mapping.type === "vulnerability") {
      stixObjects.push({
        type: "vulnerability",
        ...baseProps,
        name: ioc.value,
        external_references: [
          {
            source_name: "cve",
            external_id: ioc.value,
            url: `https://nvd.nist.gov/vuln/detail/${ioc.value}`,
          },
        ],
        description: ioc.context ?? `Vulnerability ${ioc.value} extracted from ${filename}`,
      });
    } else {
      stixObjects.push({
        type: "indicator",
        ...baseProps,
        name: ioc.value,
        description: ioc.context ?? `${ioc.type} IOC extracted from ${filename}`,
        indicator_types: ["malicious-activity"],
        pattern: makePattern(ioc.type, ioc.value),
        pattern_type: "stix",
        valid_from: baseProps.created as string,
      });
    }
  }

  const report: StixObject = {
    type: "report",
    spec_version: "2.1",
    id: reportId,
    created: now,
    modified: now,
    name: `IOC Report: ${filename}`,
    description: `Indicators of Compromise extracted from file: ${filename} (job ID: ${jobId})`,
    report_types: ["threat-report"],
    published: now,
    object_refs: objectRefs,
  };

  return {
    type: "bundle",
    id: bundleId,
    spec_version: "2.1",
    objects: [...markingDefinitions, ...stixObjects, report],
  };
}
