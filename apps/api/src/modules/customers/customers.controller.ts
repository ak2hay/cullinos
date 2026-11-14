import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Query } from "@nestjs/common";
import type { JwtPayload } from "@cullinos/auth";
import { CurrentUser, OrgId } from "../../common/decorators";
import { RequirePermissions } from "../../common/decorators/permissions.decorator";
import { CustomersService } from "./customers.service";

@Controller("customers")
@RequirePermissions("customer:read")
export class CustomersController {
  constructor(private service: CustomersService) {}

  @Get()
  list(@OrgId() orgId: string, @Query("q") q?: string) {
    return this.service.list(orgId, q);
  }

  @Get("overview")
  overview(
    @OrgId() orgId: string,
    @Query("q") q?: string,
    @Query("sort") sort?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.service.overview(orgId, {
      q,
      sort,
      page: page ? Number(page) || 1 : undefined,
      limit: limit ? Number(limit) || undefined : undefined,
    });
  }

  @Get(":id")
  get(@OrgId() orgId: string, @Param("id") id: string) {
    return this.service.get(orgId, id);
  }

  @Post()
  @RequirePermissions("customer:create")
  create(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.create(orgId, body as never, user.sub);
  }

  @Post("merge-duplicates")
  @RequirePermissions("customer:update")
  mergeDuplicates(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Body() body: { apply?: boolean },
  ) {
    return this.service.mergeDuplicates(orgId, body?.apply === true, user.sub);
  }

  @Post(":id/merge")
  @RequirePermissions("customer:update")
  mergeInto(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body() body: { mergeId?: string },
  ) {
    return this.service.mergeInto(orgId, id, body?.mergeId ?? "", user.sub);
  }

  @Patch(":id")
  @RequirePermissions("customer:update")
  update(
    @OrgId() orgId: string,
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.service.update(orgId, id, body as never, user.sub);
  }
}
