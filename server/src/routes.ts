import fs from "node:fs/promises";
import path from "node:path";
import express from "express";
import multer from "multer";
import { parseBoq } from "./parsers/boqParser";
import { parseVendor } from "./parsers/vendorParser";
import { assignLines } from "./normalizers/match";
import { prisma } from "./prisma";
import { loadMatrix, recomputeProject, rematchProject } from "./services/recompute";
import { buildAwardMemoWorkbook } from "./export/exportExcel";
import { requireAuth } from "./auth/middleware";

const uploadRoot = path.join(process.cwd(), "uploads");
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function mimeFor(filename: string, fallback: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".csv")) return "text/csv";
  if (lower.endsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return fallback || "application/octet-stream";
}

async function storeFile(projectId: string, original: string, buffer: Buffer): Promise<string> {
  const safe = original.replace(/[^a-zA-Z0-9._-]/g, "_");
  const directory = path.join(uploadRoot, projectId);
  await fs.mkdir(directory, { recursive: true });
  const stored = path.join(directory, `${Date.now()}-${safe}`);
  await fs.writeFile(stored, buffer);
  return stored;
}

async function projectForOrg(organizationId: string, projectId: string) {
  return prisma.project.findFirst({ where: { id: projectId, organizationId } });
}

export function apiRouter(): express.Router {
  const router = express.Router();

  router.get("/health", (_req, res) => {
    res.json({ ok: true });
  });

  router.use(requireAuth);

  router.get("/projects", async (req, res, next) => {
    try {
      const projects = await prisma.project.findMany({
        where: { organizationId: req.auth!.organizationId },
        orderBy: { createdAt: "desc" },
        include: { _count: { select: { items: true, vendors: true } } },
      });
      res.json(projects);
    } catch (error) {
      next(error);
    }
  });

  router.post("/projects", async (req, res, next) => {
    try {
      const name = String(req.body?.name ?? "").trim();
      if (!name) {
        res.status(400).json({ error: "Project name is required." });
        return;
      }
      const gstRate = Number(req.body?.gstRate ?? process.env.DEFAULT_GST_RATE ?? 0.18);
      const project = await prisma.project.create({
        data: { organizationId: req.auth!.organizationId, name, gstRate: Number.isFinite(gstRate) ? gstRate : 0.18 },
      });
      res.status(201).json(project);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/projects/:id", async (req, res, next) => {
    try {
      const existing = await projectForOrg(req.auth!.organizationId, req.params.id);
      if (!existing) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const gstRate = req.body?.gstRate == null ? undefined : Number(req.body.gstRate);
      const name = req.body?.name == null ? undefined : String(req.body.name).trim();
      if (gstRate != null && (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 0.5)) {
        res.status(400).json({ error: "GST rate must be between 0 and 0.50." });
        return;
      }
      const project = await prisma.project.update({
        where: { id: existing.id },
        data: {
          ...(name ? { name } : {}),
          ...(gstRate != null ? { gstRate } : {}),
        },
      });
      if (gstRate != null) await recomputeProject(project.id);
      res.json(await loadMatrix(project.id));
    } catch (error) {
      next(error);
    }
  });

  router.post("/projects/:id/boq", upload.single("file"), async (req, res, next) => {
    try {
      const existing = await projectForOrg(req.auth!.organizationId, req.params.id);
      if (!existing) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: "Attach a CSV or XLSX master BOQ." });
        return;
      }
      const lines = await parseBoq(req.file.buffer, req.file.originalname);
      await prisma.$transaction(async (tx) => {
        await tx.quoteLine.updateMany({
          where: { vendor: { projectId: req.params.id } },
          data: { boqItemId: null },
        });
        await tx.boqItem.deleteMany({ where: { projectId: req.params.id } });
        await tx.boqItem.createMany({
          data: lines.map((line, index) => ({
            projectId: req.params.id,
            itemCode: line.item_code,
            description: line.description,
            quantity: line.quantity,
            unitOfMeasure: line.unit_of_measure,
            estimatedRate: line.estimated_rate,
            sortOrder: index,
          })),
        });
      });
      await rematchProject(req.params.id);
      res.json(await loadMatrix(req.params.id));
    } catch (error) {
      next(error);
    }
  });

  router.post("/projects/:id/vendors", upload.single("file"), async (req, res, next) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: "Attach a vendor quotation." });
        return;
      }
      const project = await prisma.project.findFirst({
        where: { id: req.params.id, organizationId: req.auth!.organizationId },
        include: { items: true },
      });
      if (!project) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const mime = mimeFor(req.file.originalname, req.file.mimetype);
      const parsed = await parseVendor(req.file.buffer, req.file.originalname, mime);
      const assignments = assignLines(
        project.items.map((item) => ({ id: item.id, itemCode: item.itemCode, description: item.description })),
        parsed.map((line, index) => ({
          index,
          itemCode: line.item_code,
          description: line.vendor_item_description,
        })),
      );
      const storedPath = await storeFile(project.id, req.file.originalname, req.file.buffer);
      const vendorName = String(req.body?.vendorName ?? "").trim() || req.file.originalname.replace(/\.[^.]+$/, "");

      await prisma.vendor.create({
        data: {
          projectId: project.id,
          name: vendorName,
          fileName: req.file.originalname,
          mimeType: mime,
          storedPath,
          lines: {
            create: parsed.map((line, index) => ({
              boqItemId: assignments[index]?.boqItemId ?? null,
              vendorItemDescription: line.vendor_item_description,
              vendorItemCode: line.item_code,
              quotedQuantity: line.quoted_quantity,
              quotedUnit: line.quoted_unit,
              unitRate: line.unit_rate,
              totalPrice: line.total_price,
              taxStatus: line.tax_status,
              confidence: line.confidence,
              snippet: line.snippet,
              page: line.page,
              bboxX: line.bbox?.x ?? null,
              bboxY: line.bbox?.y ?? null,
              bboxW: line.bbox?.width ?? null,
              bboxH: line.bbox?.height ?? null,
            })),
          },
        },
      });
      await recomputeProject(project.id);
      res.status(201).json(await loadMatrix(project.id));
    } catch (error) {
      next(error);
    }
  });

  router.get("/projects/:id/matrix", async (req, res, next) => {
    try {
      const existing = await projectForOrg(req.auth!.organizationId, req.params.id);
      if (!existing) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      res.json(await loadMatrix(req.params.id));
    } catch (error) {
      next(error);
    }
  });

  router.get("/projects/:id/export.xlsx", async (req, res, next) => {
    try {
      const existing = await projectForOrg(req.auth!.organizationId, req.params.id);
      if (!existing) {
        res.status(404).json({ error: "Project not found." });
        return;
      }
      const matrix = await loadMatrix(req.params.id);
      const workbook = buildAwardMemoWorkbook(matrix);
      const safeName = matrix.project.name.replace(/[^a-zA-Z0-9._-]/g, "_") || "award-memo";
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
      res.setHeader("Content-Disposition", `attachment; filename="${safeName}-award-memo.xlsx"`);
      await workbook.xlsx.write(res);
      res.end();
    } catch (error) {
      next(error);
    }
  });

  router.patch("/lines/:id", async (req, res, next) => {
    try {
      const existing = await prisma.quoteLine.findUnique({
        where: { id: req.params.id },
        include: { vendor: { include: { project: true } } },
      });
      if (!existing || existing.vendor.project.organizationId !== req.auth!.organizationId) {
        res.status(404).json({ error: "Line not found." });
        return;
      }
      const body = req.body ?? {};
      await prisma.quoteLine.update({
        where: { id: existing.id },
        data: {
          vendorItemDescription:
            body.vendorItemDescription == null ? undefined : String(body.vendorItemDescription),
          quotedQuantity: body.quotedQuantity === undefined ? undefined : numberOrNull(body.quotedQuantity),
          quotedUnit: body.quotedUnit === undefined ? undefined : String(body.quotedUnit || "") || null,
          unitRate: body.unitRate === undefined ? undefined : numberOrNull(body.unitRate),
          totalPrice: body.totalPrice === undefined ? undefined : numberOrNull(body.totalPrice),
          taxStatus: body.taxStatus == null ? undefined : String(body.taxStatus),
          boqItemId: body.boqItemId === undefined ? undefined : body.boqItemId || null,
          confidence: 1,
          reviewed: true,
        },
      });
      await recomputeProject(existing.vendor.projectId);
      res.json(await loadMatrix(existing.vendor.projectId));
    } catch (error) {
      next(error);
    }
  });

  router.get("/vendors/:id/file", async (req, res, next) => {
    try {
      const vendor = await prisma.vendor.findUnique({ where: { id: req.params.id }, include: { project: true } });
      if (!vendor || vendor.project.organizationId !== req.auth!.organizationId) {
        res.status(404).json({ error: "Vendor file not found." });
        return;
      }
      res.setHeader("Content-Type", vendor.mimeType);
      res.setHeader("Content-Disposition", `inline; filename="${vendor.fileName}"`);
      res.send(await fs.readFile(vendor.storedPath));
    } catch (error) {
      next(error);
    }
  });

  router.get("/lines/:id/crop", async (req, res, next) => {
    try {
      const line = await prisma.quoteLine.findUnique({
        where: { id: req.params.id },
        include: { vendor: { include: { project: true } } },
      });
      if (!line || line.vendor.project.organizationId !== req.auth!.organizationId) {
        res.status(404).json({ error: "Line not found." });
        return;
      }
      if (line.bboxW == null || line.bboxH == null) {
        res.status(422).json({ error: "No snippet location is stored for this line." });
        return;
      }
      const isImage = line.vendor.mimeType.startsWith("image/");
      const isPdf = line.vendor.mimeType === "application/pdf";
      if (!isImage && !isPdf) {
        res.status(422).json({ error: "No image crop is stored for this line." });
        return;
      }
      const sharp = (await import("sharp")).default;
      let source: Buffer | string = line.vendor.storedPath;
      if (isPdf) {
        const { renderPdfPageToPng } = await import("./parsers/pdfRender");
        const fileBuffer = await fs.readFile(line.vendor.storedPath);
        source = await renderPdfPageToPng(fileBuffer, line.page ?? 1);
      }
      const image = sharp(source);
      const meta = await image.metadata();
      const width = meta.width ?? 0;
      const height = meta.height ?? 0;
      if (!width || !height || line.bboxX == null || line.bboxY == null) {
        res.status(422).json({ error: "The source image has no readable dimensions." });
        return;
      }
      const left = Math.max(0, Math.floor(line.bboxX * width));
      const top = Math.max(0, Math.floor(line.bboxY * height));
      const cropWidth = Math.max(1, Math.min(width - left, Math.floor(line.bboxW * width)));
      const cropHeight = Math.max(1, Math.min(height - top, Math.floor(line.bboxH * height)));
      const cropped = await image.extract({ left, top, width: cropWidth, height: cropHeight }).jpeg().toBuffer();
      res.setHeader("Content-Type", "image/jpeg");
      res.send(cropped);
    } catch (error) {
      next(error);
    }
  });

  return router;
}

function numberOrNull(value: unknown): number | null {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
