import { Module } from '@nestjs/common';
import { RouterModule } from '../router/router.module';
import { BudgetController } from './budget.controller';

@Module({ imports: [RouterModule], controllers: [BudgetController] })
export class BudgetModule {}
