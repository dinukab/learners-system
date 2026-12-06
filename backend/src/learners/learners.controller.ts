import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RequirePermission, RequireAnyPermission } from '../rbac/require-permission.decorator';
import { LearnersService } from './learners.service';
import { PortalLinksService } from './portal-links.service';
import {
  changeStatusSchema,
  createLearnerSchema,
  duplicateCheckSchema,
  listLearnersSchema,
  updateLearnerSchema,
  type ChangeLearnerStatus,
  type CreateLearner,
  type DuplicateCheck,
  type ListLearners,
  type UpdateLearner,
} from './learners.schemas';

const uuid = z.uuid();

@Controller()
export class LearnersController {
  constructor(
    private readonly learners: LearnersService,
    private readonly portalLinks: PortalLinksService,
  ) {}

  @Get('vehicle-classes')
  @RequireAnyPermission('learner.read', 'portal.access')
  vehicleClasses() {
    return this.learners.vehicleClasses();
  }

  @Get('learners')
  @RequirePermission('learner.read')
  list(@Query({ schema: listLearnersSchema }) query: ListLearners) {
    return this.learners.list(query);
  }

  /** The signed-in learner's own record. Declared before `:id`. */
  @Get('learners/me')
  @RequirePermission('portal.access')
  mine() {
    return this.learners.mine();
  }

  @Get('learners/duplicates')
  @RequirePermission('learner.create')
  duplicates(@Query({ schema: duplicateCheckSchema }) query: DuplicateCheck) {
    return this.learners.findDuplicates(query);
  }

  @Get('learners/:id')
  @RequirePermission('learner.read')
  get(@Param('id', { schema: uuid }) id: string) {
    return this.learners.get(id);
  }

  @Get('learners/:id/timeline')
  @RequirePermission('learner.read')
  timeline(@Param('id', { schema: uuid }) id: string) {
    return this.learners.timeline(id);
  }

  @Post('learners')
  @RequirePermission('learner.create')
  create(@Body({ schema: createLearnerSchema }) body: CreateLearner) {
    return this.learners.create(body);
  }

  @Patch('learners/:id')
  @RequirePermission('learner.update')
  update(
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: updateLearnerSchema }) body: UpdateLearner,
  ) {
    return this.learners.update(id, body);
  }

  @Post('learners/:id/status')
  @HttpCode(200)
  @RequirePermission('learner.update')
  changeStatus(
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: changeStatusSchema }) body: ChangeLearnerStatus,
  ) {
    return this.learners.changeStatus(id, body);
  }

  /** Admins (withdraw permission) only; refused while lessons, exams or money are outstanding. */
  @Delete('learners/:id')
  @HttpCode(204)
  @RequirePermission('learner.deactivate')
  async remove(@Param('id', { schema: uuid }) id: string) {
    await this.learners.remove(id);
  }

  @Post('learners/:id/portal-invite')
  @HttpCode(200)
  @RequirePermission('learner.update')
  invitePortal(@Param('id', { schema: uuid }) id: string) {
    return this.learners.invitePortal(id);
  }

  /** The learner's WhatsApp portal link (a sign-in credential, so update permission). */
  @Get('learners/:id/portal-link')
  @RequirePermission('learner.update')
  async portalLink(@Param('id', { schema: uuid }) id: string) {
    return { link: await this.portalLinks.current(id) };
  }

  @Post('learners/:id/portal-link')
  @HttpCode(200)
  @RequirePermission('learner.update')
  createPortalLink(@Param('id', { schema: uuid }) id: string) {
    return this.portalLinks.getOrCreate(id);
  }

  @Post('learners/:id/portal-link/reset')
  @HttpCode(200)
  @RequirePermission('learner.update')
  resetPortalLink(@Param('id', { schema: uuid }) id: string) {
    return this.portalLinks.reset(id);
  }
}
