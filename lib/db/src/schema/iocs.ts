import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { jobsTable } from "./jobs";

export const iocsTable = pgTable("iocs", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id").notNull().references(() => jobsTable.id, { onDelete: "cascade" }),
  type: text("type", {
    enum: ["ipv4", "ipv6", "domain", "url", "email", "md5", "sha1", "sha256", "sha512", "cve", "registry_key", "file_path", "mac_address", "asn"],
  }).notNull(),
  value: text("value").notNull(),
  context: text("context"),
  confidence: integer("confidence"),
  tlp: text("tlp", { enum: ["TLP:WHITE", "TLP:GREEN", "TLP:AMBER", "TLP:RED"] }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertIocSchema = createInsertSchema(iocsTable).omit({ id: true, createdAt: true });
export type InsertIoc = z.infer<typeof insertIocSchema>;
export type Ioc = typeof iocsTable.$inferSelect;
