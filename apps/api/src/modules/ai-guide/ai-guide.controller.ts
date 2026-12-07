import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { randomUUID } from "crypto";
import { CurrentUser, OrgId } from "../../common/decorators";
import type { JwtPayload } from "@cullinos/auth";
import { AiOrchestratorService } from "./ai-orchestrator.service";
import { AiApprovalService } from "./ai-approval.service";
import { AiProgressService } from "./ai-progress.service";
import { AiRagService } from "./ai-rag.service";
import { GroqClient } from "./groq.client";
import { RequirePermissions } from "../../common/decorators/permissions.decorator";

/** AI Guide: JWT + org scope only (no RequireModule so POS/KDS tenants can use it). */
@Controller("ai")
export class AiGuideController {
  constructor(
    private readonly orchestrator: AiOrchestratorService,
    private readonly approvals: AiApprovalService,
    private readonly progress: AiProgressService,
    private readonly rag: AiRagService,
    private readonly groq: GroqClient,
  ) {}

  @Get("health")
  health() {
    return this.groq.health();
  }

  @Post("chat")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  chat(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body()
    body: {
      message?: string;
      conversationId?: string;
      channel?: string;
      language?: string;
      route?: string;
      module?: string;
    },
  ) {
    return this.orchestrator.chat({
      organizationId: orgId,
      user,
      message: body.message ?? "",
      conversationId: body.conversationId,
      channel: body.channel,
      language: body.language,
      route: body.route,
      module: body.module,
    });
  }

  @Get("conversations")
  listConversations(@OrgId() orgId: string, @CurrentUser() user: JwtPayload) {
    return this.orchestrator.listConversations(orgId, user.sub);
  }

  @Get("conversations/:id")
  getConversation(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
  ) {
    return this.orchestrator.getConversation(orgId, user.sub, id);
  }

  @Post("actions/:id/approve")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  approve(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
  ) {
    return this.approvals.approve(id, {
      organizationId: orgId,
      userId: user.sub,
      permissions: user.permissions ?? [],
      correlationId: randomUUID(),
    });
  }

  @Post("actions/:id/reject")
  reject(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
  ) {
    return this.approvals.reject(id, {
      organizationId: orgId,
      userId: user.sub,
      permissions: user.permissions ?? [],
      correlationId: randomUUID(),
    });
  }

  @Get("progress")
  getProgress(@OrgId() orgId: string, @CurrentUser() user: JwtPayload) {
    return this.progress.getProgress(orgId, user.sub, user.permissions ?? []);
  }

  @Post("progress/:lessonId/complete")
  completeLesson(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Param("lessonId") lessonId: string,
    @Body() body: { evidence?: Record<string, unknown> },
  ) {
    return this.progress.complete(orgId, user.sub, lessonId, body?.evidence);
  }

  @Post("progress/:lessonId/skip")
  skipLesson(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Param("lessonId") lessonId: string,
  ) {
    return this.progress.skip(orgId, user.sub, lessonId);
  }

  @Post("feedback")
  feedback(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body() body: { conversationId?: string; helpful?: boolean; comment?: string },
  ) {
    return this.orchestrator.feedback({
      organizationId: orgId,
      userId: user.sub,
      conversationId: body.conversationId,
      helpful: Boolean(body.helpful),
      comment: body.comment,
    });
  }

  @Post("knowledge/reindex")
  @RequirePermissions("settings:update")
  reindex() {
    return this.rag.reindex();
  }

  @Post("voice/transcribe")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 8 * 1024 * 1024 },
    }),
  )
  async transcribe(@UploadedFile() file?: Express.Multer.File) {
    if (!file?.buffer?.length) throw new BadRequestException("Audio file required");
    const text = await this.groq.transcribe(
      file.buffer,
      file.originalname || "audio.webm",
      file.mimetype || "audio/webm",
    );
    return { text };
  }
}
