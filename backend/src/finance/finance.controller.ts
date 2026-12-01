import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermission } from '../rbac/require-permission.decorator';
import { FinanceService } from './finance.service';
import {
  createChargeSchema,
  createPaymentSchema,
  listPaymentsSchema,
  refundSchema,
  voidSchema,
  type CreateCharge,
  type CreatePayment,
  type ListPayments,
  type RefundInput,
  type VoidInput,
} from './finance.schemas';

const uuid = z.uuid();

@Controller()
export class FinanceController {
  constructor(private readonly finance: FinanceService) {}

  @Get('learners/:id/account')
  @RequirePermission('payment.read')
  account(@Param('id', { schema: uuid }) id: string) {
    return this.finance.account(id);
  }

  @Post('learners/:id/charges')
  @RequirePermission('payment.create')
  addCharge(@Param('id', { schema: uuid }) id: string, @Body({ schema: createChargeSchema }) body: CreateCharge) {
    return this.finance.addCharge(id, body);
  }

  @Post('charges/:id/void')
  @HttpCode(200)
  @RequirePermission('payment.refund')
  voidCharge(@Param('id', { schema: uuid }) id: string, @Body({ schema: voidSchema }) body: VoidInput) {
    return this.finance.voidCharge(id, body);
  }

  @Post('learners/:id/payments')
  @RequirePermission('payment.create')
  recordPayment(@Param('id', { schema: uuid }) id: string, @Body({ schema: createPaymentSchema }) body: CreatePayment) {
    return this.finance.recordPayment(id, body);
  }

  @Get('payments')
  @RequirePermission('payment.read')
  list(@Query({ schema: listPaymentsSchema }) query: ListPayments) {
    return this.finance.listPayments(query);
  }

  @Get('payments/:id')
  @RequirePermission('payment.read')
  payment(@Param('id', { schema: uuid }) id: string) {
    return this.finance.payment(id);
  }

  @Post('payments/:id/void')
  @HttpCode(200)
  @RequirePermission('payment.refund')
  voidPayment(@Param('id', { schema: uuid }) id: string, @Body({ schema: voidSchema }) body: VoidInput) {
    return this.finance.voidPayment(id, body);
  }

  @Post('payments/:id/refunds')
  @RequirePermission('payment.refund')
  refund(@Param('id', { schema: uuid }) id: string, @Body({ schema: refundSchema }) body: RefundInput) {
    return this.finance.refund(id, body);
  }

  @Get('finance/balances')
  @RequirePermission('payment.read')
  balances() {
    return this.finance.balances();
  }

  // ─── Learner portal ──

  @Get('me/account')
  @RequirePermission('portal.access')
  myAccount() {
    return this.finance.myAccount();
  }

  @Get('me/payments/:id')
  @RequirePermission('portal.access')
  myPayment(@Param('id', { schema: uuid }) id: string) {
    return this.finance.myPayment(id);
  }
}
