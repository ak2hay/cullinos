import { Body, Controller, Get, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from "class-validator";
import type { JwtPayload } from "@cullinos/auth";
import { CurrentUser, RequirePlatformPermission, RequiresApproval } from "../../common/decorators";
import { PLATFORM_ROLES } from "../../common/platform-permissions";
import { SuperAdminGuard } from "../marketing/guards/super-admin.guard";
import { PlatformTeamService } from "./platform-team.service";

class InviteStaffDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsIn(PLATFORM_ROLES)
  platformRole!: string;

  @IsOptional() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @IsString() departmentId?: string;
  @IsOptional() @IsString() teamId?: string;
  @IsOptional() @IsString() managerUserId?: string;
  @IsOptional() @IsString() @MaxLength(80) region?: string;
  @IsOptional() @IsString() @MaxLength(120) location?: string;
}

class UpdateStaffDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(20) phone?: string | null;
}

class ChangeRoleDto {
  @IsIn(PLATFORM_ROLES)
  platformRole!: string;
}

class DeactivateStaffDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

@Controller("super-admin/team")
@UseGuards(SuperAdminGuard)
@RequirePlatformPermission("team.manage")
export class PlatformTeamController {
  constructor(private team: PlatformTeamService) {}

  @Get()
  list() {
    return this.team.list();
  }

  @Get("roles")
  roles() {
    return this.team.roles();
  }

  @Post()
  @RequiresApproval("team.invite", "Onboard employee")
  invite(@CurrentUser() user: JwtPayload, @Body() dto: InviteStaffDto) {
    return this.team.invite(user, dto);
  }

  @Patch(":id/role")
  changeRole(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body() dto: ChangeRoleDto,
  ) {
    return this.team.changeRole(user, id, dto.platformRole);
  }

  @Patch(":id/deactivate")
  deactivate(
    @CurrentUser() user: JwtPayload,
    @Param("id") id: string,
    @Body() dto: DeactivateStaffDto,
  ) {
    return this.team.deactivate(user, id, dto?.reason);
  }

  @Patch(":id/activate")
  activate(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.team.activate(user, id);
  }

  @Post(":id/reset-password")
  resetPassword(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.team.resetPassword(user, id);
  }

  @Post(":id/resend-invite")
  resendInvite(@CurrentUser() user: JwtPayload, @Param("id") id: string) {
    return this.team.resendInvite(user, id);
  }

  @Patch(":id")
  update(@CurrentUser() user: JwtPayload, @Param("id") id: string, @Body() dto: UpdateStaffDto) {
    return this.team.update(user, id, dto);
  }
}
