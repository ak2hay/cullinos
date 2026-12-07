import { Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AI_LESSONS, lessonsForRole } from "./ai-lessons";

@Injectable()
export class AiProgressService {
  constructor(private readonly prisma: PrismaService) {}

  async getProgress(organizationId: string, userId: string, permissions: string[]) {
    const roleHint = permissions.includes("settings:update")
      ? "owner"
      : permissions.includes("pos:access")
        ? "cashier"
        : permissions.includes("kitchen:read")
          ? "kitchen"
          : "manager";
    const lessons = lessonsForRole(roleHint);
    const rows = await this.prisma.aiUserProgress.findMany({
      where: {
        organizationId,
        userId,
        lessonId: { in: lessons.map((l) => l.id) },
      },
    });
    const byId = new Map(rows.map((r) => [r.lessonId, r]));
    return {
      roleHint,
      lessons: lessons.map((lesson) => {
        const row = byId.get(lesson.id);
        return {
          ...lesson,
          status: row?.status ?? "not_started",
          completedAt: row?.completedAt ?? null,
        };
      }),
    };
  }

  async complete(
    organizationId: string,
    userId: string,
    lessonId: string,
    evidence?: Record<string, unknown>,
  ) {
    if (!AI_LESSONS.some((l) => l.id === lessonId)) {
      throw new NotFoundException("Unknown lesson");
    }
    return this.prisma.aiUserProgress.upsert({
      where: {
        organizationId_userId_lessonId: { organizationId, userId, lessonId },
      },
      create: {
        organizationId,
        userId,
        lessonId,
        status: "completed",
        completedAt: new Date(),
        evidenceJson: (evidence ?? { confirmedByUser: true }) as Prisma.InputJsonValue,
      },
      update: {
        status: "completed",
        completedAt: new Date(),
        evidenceJson: (evidence ?? { confirmedByUser: true }) as Prisma.InputJsonValue,
      },
    });
  }

  async skip(organizationId: string, userId: string, lessonId: string) {
    if (!AI_LESSONS.some((l) => l.id === lessonId)) {
      throw new NotFoundException("Unknown lesson");
    }
    return this.prisma.aiUserProgress.upsert({
      where: {
        organizationId_userId_lessonId: { organizationId, userId, lessonId },
      },
      create: {
        organizationId,
        userId,
        lessonId,
        status: "skipped",
        evidenceJson: { skippedByUser: true } as Prisma.InputJsonValue,
      },
      update: {
        status: "skipped",
        evidenceJson: { skippedByUser: true } as Prisma.InputJsonValue,
      },
    });
  }
}
