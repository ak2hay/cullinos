import { Module, forwardRef } from "@nestjs/common";
import { WebsocketModule } from "../../websocket/websocket.module";
import { KitchenController } from "./kitchen.controller";
import { KitchenService } from "./kitchen.service";
import { RecipesModule } from "../recipes/recipes.module";
import { OrdersModule } from "../orders/orders.module";

@Module({
  imports: [WebsocketModule, RecipesModule, forwardRef(() => OrdersModule)],
  controllers: [KitchenController],
  providers: [KitchenService],
  exports: [KitchenService],
})
export class KitchenModule {}
