import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiTags,
} from "@nestjs/swagger";
import { z } from "zod";
import type { AuthenticatedUser } from "../auth/auth.types.js";
import { CurrentUser } from "../auth/current-user.decorator.js";
import { parseRequest } from "../http/validation.js";
import { DevicesService } from "./devices.service.js";

const deviceListQuerySchema = z
  .object({
    homeId: z.string().uuid().optional(),
    roomId: z.string().uuid().optional(),
    connectionStatus: z
      .enum(["ONLINE", "OFFLINE", "CONNECTING", "ERROR"])
      .optional(),
  })
  .strict();

const relayCommandBodySchema = z.object({ relayState: z.boolean() }).strict();
const currentLimitBodySchema = z.object({ currentLimitMa: z.number().int().min(20).max(10_000) }).strict();
const registerDeviceBodySchema = z
  .object({
    homeId: z.string().uuid(),
    roomId: z.string().uuid(),
    name: z.string().trim().min(1).max(120),
    icon: z.string().trim().min(1).max(60).optional(),
  })
  .strict();
const deviceIdSchema = z.string().uuid();
const idempotencyKeySchema = z.string().min(8).max(120);

@ApiTags("devices")
@ApiBearerAuth()
@Controller("v1/devices")
export class DevicesController {
  constructor(private readonly devices: DevicesService) {}

  @Get()
  @ApiOkResponse({ description: "Devices visible to the authenticated user" })
  list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const query = parseRequest(deviceListQuerySchema, rawQuery);
    return this.devices.listForUser(user.id, query);
  }

  @Get(":deviceId")
  @ApiOkResponse({
    description: "Authorized device detail and latest confirmed state",
  })
  get(
    @CurrentUser() user: AuthenticatedUser,
    @Param("deviceId") rawDeviceId: string,
  ) {
    return this.devices.getForUser(
      user.id,
      parseRequest(deviceIdSchema, rawDeviceId),
    );
  }

  @Post("simulated")
  @ApiCreatedResponse({
    description: "Simulated smart plug created for UI and API testing",
  })
  createSimulated(
    @CurrentUser() user: AuthenticatedUser,
    @Body() rawBody: unknown,
  ) {
    return this.devices.createSimulatedDevice(
      user.id,
      parseRequest(registerDeviceBodySchema, rawBody),
    );
  }

  @Post("physical")
  @ApiCreatedResponse({ description: "Physical smart plug registered for telemetry" })
  registerPhysical(
    @CurrentUser() user: AuthenticatedUser,
    @Body() rawBody: unknown,
  ) {
    return this.devices.registerPhysicalDevice(
      user.id,
      parseRequest(registerDeviceBodySchema, rawBody),
    );
  }

  @Patch(":deviceId/current-limit")
  setCurrentLimit(
    @CurrentUser() user: AuthenticatedUser,
    @Param("deviceId") rawDeviceId: string,
    @Body() rawBody: unknown,
  ) {
    const deviceId = parseRequest(deviceIdSchema, rawDeviceId);
    const { currentLimitMa } = parseRequest(currentLimitBodySchema, rawBody);
    return this.devices.setCurrentLimit(user.id, deviceId, currentLimitMa);
  }

  @Post(":deviceId/commands/relay")
  @ApiAcceptedResponse({
    description: "Durable relay command accepted for delivery",
  })
  requestRelayState(
    @CurrentUser() user: AuthenticatedUser,
    @Param("deviceId") rawDeviceId: string,
    @Headers("idempotency-key") rawIdempotencyKey: string | undefined,
    @Body() rawBody: unknown,
  ) {
    const deviceId = parseRequest(deviceIdSchema, rawDeviceId);
    const idempotencyKey = parseRequest(
      idempotencyKeySchema,
      rawIdempotencyKey,
    );
    const body = parseRequest(relayCommandBodySchema, rawBody);
    return this.devices.requestRelayState(
      user.id,
      deviceId,
      body.relayState,
      idempotencyKey,
    );
  }

  @Get(":deviceId/commands/relay/:commandId")
  @ApiOkResponse({ description: "Authorized relay command status" })
  getRelayCommand(
    @CurrentUser() user: AuthenticatedUser,
    @Param("deviceId") rawDeviceId: string,
    @Param("commandId") rawCommandId: string,
  ) {
    return this.devices.getRelayCommand(
      user.id,
      parseRequest(deviceIdSchema, rawDeviceId),
      parseRequest(deviceIdSchema, rawCommandId),
    );
  }
}
