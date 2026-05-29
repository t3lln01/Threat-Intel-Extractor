import path from "path";
import fs from "fs/promises";

export async function extractTextFromFile(filePath: string, mimeType: string, originalName: string): Promise<string> {
  const ext = path.extname(originalName).toLowerCase();

  // PDF — uses pdf-parse v2 class-based API: new PDFParse({ data: buffer }).getText()
  // pdfjs-dist v4 (bundled inside pdf-parse v2) requires DOMMatrix which doesn't
  // exist in Node.js. Stub it before the dynamic import so pdfjs-dist initialises.
  if (mimeType === "application/pdf" || ext === ".pdf") {
    if (typeof (globalThis as Record<string, unknown>).DOMMatrix === "undefined") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (globalThis as any).DOMMatrix = class DOMMatrix {
        a=1; b=0; c=0; d=1; e=0; f=0;
        m11=1; m12=0; m13=0; m14=0; m21=0; m22=1; m23=0; m24=0;
        m31=0; m32=0; m33=1; m34=0; m41=0; m42=0; m43=0; m44=1;
        is2D=true; isIdentity=true;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        static fromMatrix() { return new (globalThis as any).DOMMatrix(); }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        static fromFloat32Array() { return new (globalThis as any).DOMMatrix(); }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        static fromFloat64Array() { return new (globalThis as any).DOMMatrix(); }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        multiply() { return new (globalThis as any).DOMMatrix(); }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        translate() { return new (globalThis as any).DOMMatrix(); }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        scale() { return new (globalThis as any).DOMMatrix(); }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        rotate() { return new (globalThis as any).DOMMatrix(); }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        inverse() { return new (globalThis as any).DOMMatrix(); }
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        transformPoint(p: any) { return p; }
      };
    }
    const { PDFParse } = await import("pdf-parse");
    const buffer = await fs.readFile(filePath);
    const parser = new PDFParse({ data: buffer });
    const result = await parser.getText();
    await parser.destroy();
    return result.text;
  }

  // Word documents
  if (
    mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    ext === ".docx"
  ) {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  }

  if (mimeType === "application/msword" || ext === ".doc") {
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ path: filePath });
    return result.value;
  }

  // Excel / CSV
  if (
    mimeType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
    mimeType === "application/vnd.ms-excel" ||
    ext === ".xlsx" ||
    ext === ".xls"
  ) {
    const XLSX = await import("xlsx");
    const workbook = XLSX.readFile(filePath);
    const texts: string[] = [];
    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const csv = XLSX.utils.sheet_to_csv(sheet);
      texts.push(`Sheet: ${sheetName}\n${csv}`);
    }
    return texts.join("\n\n");
  }

  if (mimeType === "text/csv" || ext === ".csv") {
    return await fs.readFile(filePath, "utf-8");
  }

  // Plain text fallback
  return await fs.readFile(filePath, "utf-8");
}
