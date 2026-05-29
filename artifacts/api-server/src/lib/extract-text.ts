import path from "path";
import fs from "fs/promises";

export async function extractTextFromFile(filePath: string, mimeType: string, originalName: string): Promise<string> {
  const ext = path.extname(originalName).toLowerCase();

  // PDF — uses pdf-parse v2 class-based API: new PDFParse({ data: buffer }).getText()
  if (mimeType === "application/pdf" || ext === ".pdf") {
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
