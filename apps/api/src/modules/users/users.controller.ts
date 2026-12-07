import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { CurrentUser, OrgId } from "../../common/decorators";
import type { JwtPayload } from "@cullinos/auth";
import { CreateStaffUserDto } from "./dto/user.dto";
import { RequirePermissions } from "../../common/decorators/permissions.decorator";
import { UsersService, type UpdateStaffUserInput } from "./users.service";

@Controller("users")
export class UsersController {
  constructor(private service: UsersService) {}

  @Get()
  @RequirePermissions("staff:read", "org:manage_users")
  list(@OrgId() orgId: string) {
    return this.service.list(orgId);
  }

  /** Restaurant owner creates floor staff, managers, cashiers, etc. */
  @Post()
  @RequirePermissions("staff:manage", "org:manage_users")
  create(
    @OrgId() orgId: string,
    @Body() body: CreateStaffUserDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.service.createStaffUser(orgId, body, user.sub);
  }

  /** Edit name, phone (waiter OTP login) or role of a staff member. */
  @Patch(":id")
  @RequirePermissions("staff:manage", "org:manage_users")
  update(
    @OrgId() orgId: string,
    @Param("id") id: string,
    @Body() body: UpdateStaffUserInput,
  ) {
    return this.service.updateStaffUser(orgId, id, {
      name: typeof body?.name === "string" ? body.name : undefined,
      phone:
        body?.phone === null || typeof body?.phone === "string" ? body.phone : undefined,
      roleSlug: typeof body?.roleSlug === "string" ? body.roleSlug : undefined,
    });
  }

  @Patch(":id/deactivate")
  @RequirePermissions("staff:manage", "org:manage_users")
  deactivate(@OrgId() orgId: string, @Param("id") id: string) {
    return this.service.deactivate(orgId, id);
  }

  @Patch(":id/activate")
  @RequirePermissions("staff:manage", "org:manage_users")
  activate(@OrgId() orgId: string, @Param("id") id: string) {
    return this.service.activate(orgId, id);
  }

  @Delete(":id")
  @RequirePermissions("staff:manage", "org:manage_users")
  remove(@OrgId() orgId: string, @Param("id") id: string) {
    return this.service.remove(orgId, id);
  }
}
