import { Router, type IRouter } from "express";
import multer from "multer";
import path from "path";
import os from "os";
import fs from "fs/promises";
import { eq } from "drizzle-orm";
import { db, jobsTable, iocsTable } from "@workspace/db";
import { extractTextFromFile } from "../lib/extract-text";
import { extractIocs } from "../lib/ioc-extractor";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const upload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB
  fileFilter: (_req, file, cb) => {
    const allowedExts = [".pdf", ".doc", ".docx", ".xls", ".xlsx", ".csv", ".txt"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error(`Unsupported file type: ${ext}`));
    }
  },
});

router.post("/upload", upload.single("file"), async (req, res): Promise<void> => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "No file uploaded" });
    return;
  }

  const [job] = await db
    .insert(jobsTable)
    .values({
      filename: file.filename,
      originalName: file.originalname,
      mimeType: file.mimetype || "application/octet-stream",
      status: "pending",
    })
    .returning();

  req.log.info({ jobId: job.id, filename: file.originalname }, "Job created");

  // Process asynchronously — don't await
  processJob(job.id, file.path, file.mimetype || "application/octet-stream", file.originalname).catch(
    (err: unknown) => {
      logger.error({ err, jobId: job.id }, "Unhandled error in job processing");
    }
  );

  res.status(201).json({ id: job.id, filename: job.originalName, status: job.status });
});

async function processJob(
  jobId: number,
  filePath: string,
  mimeType: string,
  originalName: string
): Promise<void> {
  try {
    await db.update(jobsTable).set({ status: "processing" }).where(eq(jobsTable.id, jobId));

    logger.info({ jobId }, "Extracting text from file");
    const text = await extractTextFromFile(filePath, mimeType, originalName);

    logger.info({ jobId, textLength: text.length }, "Text extracted, calling OpenAI");
    const iocs = await extractIocs(text, originalName);

    logger.info({ jobId, iocCount: iocs.length }, "IOCs extracted, saving to DB");

    if (iocs.length > 0) {
      await db.insert(iocsTable).values(
        iocs.map((ioc) => ({
          jobId,
          type: ioc.type,
          value: ioc.value,
          context: ioc.context,
          confidence: ioc.confidence,
          tlp: ioc.tlp,
        }))
      );
    }

    await db
      .update(jobsTable)
      .set({ status: "complete", iocCount: iocs.length })
      .where(eq(jobsTable.id, jobId));

    logger.info({ jobId, iocCount: iocs.length }, "Job complete");
  } catch (err) {
    logger.error({ err, jobId }, "Job processing failed");
    await db
      .update(jobsTable)
      .set({
        status: "error",
        errorMessage: err instanceof Error ? err.message : "Unknown error",
      })
      .where(eq(jobsTable.id, jobId));
  } finally {
    try {
      await fs.unlink(filePath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export default router;
