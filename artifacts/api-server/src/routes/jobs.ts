import { Router, type IRouter } from "express";
import { eq, sql, desc } from "drizzle-orm";
import { db, jobsTable, iocsTable } from "@workspace/db";
import { buildStixBundle } from "../lib/stix";
import {
  GetJobParams,
  GetJobStixParams,
  DeleteJobParams,
  GetJobResponse,
  GetJobStixResponse,
  ListJobsResponse,
  GetJobStatsResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/jobs/stats", async (_req, res): Promise<void> => {
  const jobs = await db.select({ status: jobsTable.status }).from(jobsTable);
  const iocs = await db.select({ type: iocsTable.type }).from(iocsTable);

  const byStatus: Record<string, number> = {};
  for (const j of jobs) {
    byStatus[j.status] = (byStatus[j.status] ?? 0) + 1;
  }

  const byIocType: Record<string, number> = {};
  for (const i of iocs) {
    byIocType[i.type] = (byIocType[i.type] ?? 0) + 1;
  }

  res.json(
    GetJobStatsResponse.parse({
      totalJobs: jobs.length,
      totalIocs: iocs.length,
      byStatus,
      byIocType,
    })
  );
});

router.get("/jobs", async (_req, res): Promise<void> => {
  const jobs = await db
    .select({
      id: jobsTable.id,
      filename: jobsTable.originalName,
      status: jobsTable.status,
      iocCount: jobsTable.iocCount,
      errorMessage: jobsTable.errorMessage,
      createdAt: jobsTable.createdAt,
      updatedAt: jobsTable.updatedAt,
    })
    .from(jobsTable)
    .orderBy(desc(jobsTable.createdAt));

  res.json(ListJobsResponse.parse(jobs.map(j => ({
    ...j,
    createdAt: j.createdAt instanceof Date ? j.createdAt.toISOString() : j.createdAt,
    updatedAt: j.updatedAt instanceof Date ? j.updatedAt.toISOString() : j.updatedAt,
  }))));
});

router.get("/jobs/:id", async (req, res): Promise<void> => {
  const params = GetJobParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [job] = await db
    .select({
      id: jobsTable.id,
      filename: jobsTable.originalName,
      status: jobsTable.status,
      iocCount: jobsTable.iocCount,
      errorMessage: jobsTable.errorMessage,
      createdAt: jobsTable.createdAt,
      updatedAt: jobsTable.updatedAt,
    })
    .from(jobsTable)
    .where(eq(jobsTable.id, params.data.id));

  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  const iocs = await db
    .select()
    .from(iocsTable)
    .where(eq(iocsTable.jobId, params.data.id))
    .orderBy(iocsTable.type, iocsTable.value);

  res.json(
    GetJobResponse.parse({
      ...job,
      createdAt: job.createdAt instanceof Date ? job.createdAt.toISOString() : job.createdAt,
      updatedAt: job.updatedAt instanceof Date ? job.updatedAt.toISOString() : job.updatedAt,
      iocs: iocs.map(ioc => ({
        ...ioc,
        createdAt: ioc.createdAt instanceof Date ? ioc.createdAt.toISOString() : ioc.createdAt,
      })),
    })
  );
});

router.get("/jobs/:id/stix", async (req, res): Promise<void> => {
  const params = GetJobStixParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [job] = await db
    .select()
    .from(jobsTable)
    .where(eq(jobsTable.id, params.data.id));

  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  if (job.status !== "complete") {
    res.status(400).json({ error: `Job is ${job.status}, not complete` });
    return;
  }

  const iocs = await db
    .select()
    .from(iocsTable)
    .where(eq(iocsTable.jobId, params.data.id));

  const bundle = buildStixBundle(job.id, job.originalName, iocs);

  res.json(GetJobStixResponse.parse(bundle));
});

router.delete("/jobs/:id", async (req, res): Promise<void> => {
  const params = DeleteJobParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [job] = await db
    .delete(jobsTable)
    .where(eq(jobsTable.id, params.data.id))
    .returning();

  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }

  res.sendStatus(204);
});

export default router;
