import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { requireApiAuth } from "@/lib/auth/session";
import { handleApiError, jsonOk } from "@/lib/http/api-response";
import { requireSystemPermission } from "@/lib/permissions/evaluator";

export async function GET(request: NextRequest) {
  try {
    const { ctx } = await requireApiAuth();
    if (!ctx.isSuperAdmin && !ctx.isAdmin) {
      requireSystemPermission(ctx, "audit.view");
    }

    const sp = request.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const action = sp.get("action") || "";
    const status = sp.get("status") || "";
    const fromParam = sp.get("from") || "";
    const toParam = sp.get("to") || "";
    const format = sp.get("format") || "json";
    const page = Math.max(1, Number(sp.get("page") || 1));
    const pageSize = Math.min(100, Math.max(1, Number(sp.get("pageSize") || 25)));

    const where = {
      ...(action ? { action: { contains: action, mode: "insensitive" as const } } : {}),
      ...(status === "SUCCESS" || status === "FAILURE" || status === "DENIED"
        ? { status: status as "SUCCESS" | "FAILURE" | "DENIED" }
        : {}),
      ...(fromParam || toParam
        ? {
            createdAt: {
              ...(fromParam ? { gte: new Date(fromParam) } : {}),
              ...(toParam
                ? { lte: new Date(`${toParam}T23:59:59.999Z`) }
                : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { description: { contains: search, mode: "insensitive" as const } },
              { action: { contains: search, mode: "insensitive" as const } },
              { actor: { name: { contains: search, mode: "insensitive" as const } } },
              { actor: { email: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    if (format === "csv") {
      const logs = await prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        take: 1000,
        include: { actor: { select: { name: true, email: true } } },
      });
      const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`;
      const lines = [
        ["Timestamp", "User", "Action", "Resource Type", "Resource ID", "Status", "IP", "Description"]
          .map(esc)
          .join(","),
        ...logs.map((l) =>
          [
            l.createdAt.toISOString(),
            l.actor ? `${l.actor.name} (${l.actor.email})` : "System",
            l.action,
            l.resourceType,
            l.resourceId ?? "",
            l.status,
            l.ipAddress ?? "",
            l.description,
          ]
            .map(esc)
            .join(","),
        ),
      ];
      return new NextResponse(lines.join("\r\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="audit-logs.csv"`,
        },
      });
    }

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: { actor: { select: { id: true, name: true, email: true } } },
      }),
    ]);

    return jsonOk({
      logs: logs.map((l) => ({
        id: l.id,
        action: l.action,
        resourceType: l.resourceType,
        resourceId: l.resourceId,
        description: l.description,
        ipAddress: l.ipAddress,
        userAgent: l.userAgent,
        status: l.status,
        actor: l.actor,
        createdAt: l.createdAt.toISOString(),
      })),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
