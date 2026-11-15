import { FLAG, type Flag, type TaxStatus } from "../domain";
import { buildMatrix, type MatrixLine, type MatrixResult } from "../matrix/matrixEngine";
import { assignLines } from "../normalizers/match";
import { normalizeLine, withRateAnomalies } from "../normalizers/normalizer";
import { prisma } from "../prisma";

type Draft = {
  id: string;
  boqItemId: string | null;
  vendorItemDescription: string;
  quotedQuantity: number | null;
  quotedUnit: string | null;
  unitRate: number | null;
  totalPrice: number | null;
  taxStatus: TaxStatus;
  confidence: number;
  reviewed: boolean;
};

function draftsFrom(lines: {
  id: string;
  boqItemId: string | null;
  vendorItemDescription: string;
  quotedQuantity: number | null;
  quotedUnit: string | null;
  unitRate: number | null;
  totalPrice: number | null;
  taxStatus: string;
  confidence: number;
  reviewed: boolean;
}[]): Draft[] {
  return lines.map((line) => ({
    ...line,
    taxStatus: line.taxStatus as TaxStatus,
  }));
}

export async function recomputeProject(projectId: string): Promise<void> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { items: true, vendors: { include: { lines: true } } },
  });
  if (!project) return;

  const itemsById = new Map(project.items.map((item) => [item.id, item]));
  const drafts = draftsFrom(project.vendors.flatMap((vendor) => vendor.lines));
  const normalized = drafts.map((line) => {
    const boq = line.boqItemId ? itemsById.get(line.boqItemId) : undefined;
    if (!boq) {
      return {
        id: line.id,
        boqItemId: null,
        normalizedQuantity: null,
        normalizedUnitRate: null,
        normalizedTotal: null,
        flags: [FLAG.UNMATCHED] as Flag[],
      };
    }
    const result = normalizeLine({
      quotedQuantity: line.quotedQuantity,
      quotedUnit: line.quotedUnit,
      unitRate: line.unitRate,
      totalPrice: line.totalPrice,
      taxStatus: line.taxStatus,
      boqUnit: boq.unitOfMeasure,
      boqQuantity: boq.quantity,
      estimatedRate: boq.estimatedRate,
      gstRate: project.gstRate,
      confidence: line.confidence,
      reviewed: line.reviewed,
    });
    return {
      id: line.id,
      boqItemId: line.boqItemId,
      normalizedQuantity: result.normalizedQuantity,
      normalizedUnitRate: result.normalizedUnitRate,
      normalizedTotal: result.normalizedTotal,
      flags: result.flags,
    };
  });

  const flagged = withRateAnomalies(normalized);
  if (flagged.length === 0) return;
  await prisma.$transaction(
    flagged.map((line) =>
      prisma.quoteLine.update({
        where: { id: line.id },
        data: {
          normalizedQuantity: line.normalizedQuantity,
          normalizedUnitRate: line.normalizedUnitRate,
          normalizedTotal: line.normalizedTotal,
          flags: line.flags,
        },
      }),
    ),
  );
}

export async function rematchProject(projectId: string): Promise<void> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { items: true, vendors: { include: { lines: true } } },
  });
  if (!project) return;

  const updates = project.vendors.flatMap((vendor) => {
    const assignments = assignLines(
      project.items.map((item) => ({ id: item.id, itemCode: item.itemCode, description: item.description })),
      vendor.lines.map((line, index) => ({
        index,
        itemCode: line.vendorItemCode,
        description: line.vendorItemDescription,
      })),
    );
    return assignments.map((assignment) => ({
      id: vendor.lines[assignment.index].id,
      boqItemId: assignment.boqItemId,
    }));
  });

  if (updates.length > 0) {
    await prisma.$transaction(
      updates.map((update) =>
        prisma.quoteLine.update({
          where: { id: update.id },
          data: { boqItemId: update.boqItemId },
        }),
      ),
    );
  }
  await recomputeProject(projectId);
}

export async function loadMatrix(projectId: string): Promise<MatrixResult & {
  project: { id: string; name: string; gstRate: number };
  vendors: { id: string; name: string; fileName: string }[];
}> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      vendors: { orderBy: { createdAt: "asc" }, include: { lines: true } },
    },
  });
  if (!project) throw new Error("Project not found.");

  const itemsById = new Map(project.items.map((item) => [item.id, item]));
  const vendorName = new Map(project.vendors.map((vendor) => [vendor.id, vendor.name]));
  const lines: MatrixLine[] = project.vendors.flatMap((vendor) =>
    vendor.lines.map((line) => {
      const boq = line.boqItemId ? itemsById.get(line.boqItemId) : undefined;
      return {
        id: line.id,
        vendorId: vendor.id,
        vendorName: vendorName.get(vendor.id) ?? vendor.name,
        boqItemId: line.boqItemId,
        vendorItemDescription: line.vendorItemDescription,
        quotedQuantity: line.quotedQuantity,
        quotedUnit: line.quotedUnit,
        unitRate: line.unitRate,
        totalPrice: line.totalPrice,
        taxStatus: line.taxStatus,
        confidence: line.confidence,
        snippet: line.snippet,
        page: line.page,
        normalizedUnitRate: line.normalizedUnitRate,
        extendedCost:
          line.normalizedUnitRate != null && boq ? line.normalizedUnitRate * boq.quantity : null,
        flags: line.flags as Flag[],
        reviewed: line.reviewed,
      };
    }),
  );

  const matrix = buildMatrix(
    project.items.map((item) => ({
      id: item.id,
      itemCode: item.itemCode,
      description: item.description,
      quantity: item.quantity,
      unitOfMeasure: item.unitOfMeasure,
      estimatedRate: item.estimatedRate,
    })),
    project.vendors.map((vendor) => ({ id: vendor.id, name: vendor.name })),
    lines,
  );

  return {
    ...matrix,
    project: { id: project.id, name: project.name, gstRate: project.gstRate },
    vendors: project.vendors.map((vendor) => ({
      id: vendor.id,
      name: vendor.name,
      fileName: vendor.fileName,
    })),
  };
}
