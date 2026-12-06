import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { RequireAnyPermission, RequirePermission } from '../rbac/require-permission.decorator';
import { InstructorsService } from './instructors.service';
import { VehiclesService } from './vehicles.service';
import { BookingsService } from './bookings.service';
import {
  attendanceSchema,
  availabilitySchema,
  cancelSchema,
  createBookingSchema,
  createInstructorSchema,
  createVehicleSchema,
  feedbackSchema,
  leaveSchema,
  listBookingsSchema,
  maintenanceSchema,
  rescheduleSchema,
  updateInstructorSchema,
  updateVehicleSchema,
  workingHoursSchema,
  type AttendanceInput,
  type AvailabilityQuery,
  type CreateBooking,
  type CreateInstructor,
  type CreateVehicle,
  type FeedbackInput,
  type LeaveInput,
  type ListBookings,
  type MaintenanceInput,
  type RescheduleBooking,
  type UpdateInstructor,
  type UpdateVehicle,
  type WorkingHoursInput,
} from './scheduling.schemas';

const uuid = z.uuid();
const includeAll = z.object({ all: z.enum(['true', 'false']).optional() });

@Controller('instructors')
export class InstructorsController {
  constructor(private readonly instructors: InstructorsService) {}

  @Get()
  @RequireAnyPermission('instructor.read', 'booking.read')
  list(@Query({ schema: includeAll }) query: { all?: string }) {
    return this.instructors.list(query.all === 'true');
  }

  /** The signed-in user's instructor profile (null if they aren't one). */
  @Get('me')
  @Can.Anyone()
  mine() {
    return this.instructors.mine();
  }

  @Get('candidates')
  @RequirePermission('instructor.manage')
  candidates() {
    return this.instructors.candidates();
  }

  @Get(':id')
  @RequireAnyPermission('instructor.read', 'booking.read')
  get(@Param('id', { schema: uuid }) id: string) {
    return this.instructors.get(id);
  }

  @Post()
  @RequirePermission('instructor.manage')
  create(@Body({ schema: createInstructorSchema }) body: CreateInstructor) {
    return this.instructors.create(body);
  }

  @Patch(':id')
  @RequirePermission('instructor.manage')
  update(@Param('id', { schema: uuid }) id: string, @Body({ schema: updateInstructorSchema }) body: UpdateInstructor) {
    return this.instructors.update(id, body);
  }

  @Put(':id/working-hours')
  @RequirePermission('instructor.manage')
  setWorkingHours(
    @Param('id', { schema: uuid }) id: string,
    @Body({ schema: z.object({ hours: workingHoursSchema }) }) body: { hours: WorkingHoursInput },
  ) {
    return this.instructors.setWorkingHours(id, body.hours);
  }

  @Post(':id/leave')
  @RequirePermission('instructor.manage')
  addLeave(@Param('id', { schema: uuid }) id: string, @Body({ schema: leaveSchema }) body: LeaveInput) {
    return this.instructors.addLeave(id, body);
  }

  @Delete(':id/leave/:leaveId')
  @RequirePermission('instructor.manage')
  removeLeave(@Param('id', { schema: uuid }) id: string, @Param('leaveId', { schema: uuid }) leaveId: string) {
    return this.instructors.removeLeave(id, leaveId);
  }

  /** Deletes the instructor profile; the staff account stays. */
  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('instructor.manage')
  async remove(@Param('id', { schema: uuid }) id: string) {
    await this.instructors.remove(id);
  }
}

@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get()
  @RequireAnyPermission('vehicle.read', 'booking.read')
  list(@Query({ schema: includeAll }) query: { all?: string }) {
    return this.vehicles.list(query.all === 'true');
  }

  @Get(':id')
  @RequireAnyPermission('vehicle.read', 'booking.read')
  get(@Param('id', { schema: uuid }) id: string) {
    return this.vehicles.get(id);
  }

  @Post()
  @RequirePermission('vehicle.manage')
  create(@Body({ schema: createVehicleSchema }) body: CreateVehicle) {
    return this.vehicles.create(body);
  }

  @Patch(':id')
  @RequirePermission('vehicle.manage')
  update(@Param('id', { schema: uuid }) id: string, @Body({ schema: updateVehicleSchema }) body: UpdateVehicle) {
    return this.vehicles.update(id, body);
  }

  @Get(':id/maintenance')
  @RequirePermission('vehicle.read')
  maintenance(@Param('id', { schema: uuid }) id: string) {
    return this.vehicles.maintenance(id);
  }

  @Post(':id/maintenance')
  @RequirePermission('vehicle.manage')
  addMaintenance(@Param('id', { schema: uuid }) id: string, @Body({ schema: maintenanceSchema }) body: MaintenanceInput) {
    return this.vehicles.addMaintenance(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermission('vehicle.manage')
  async remove(@Param('id', { schema: uuid }) id: string) {
    await this.vehicles.remove(id);
  }
}

@Controller()
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get('bookings')
  @RequireAnyPermission('booking.read', 'attendance.record')
  list(@Query({ schema: listBookingsSchema }) query: ListBookings) {
    return this.bookings.list(query);
  }

  /** Declared before `bookings/:id`. */
  @Get('bookings/availability')
  @RequirePermission('booking.manage')
  availability(@Query({ schema: availabilitySchema }) query: AvailabilityQuery) {
    return this.bookings.availability(query);
  }

  @Get('bookings/:id')
  @RequireAnyPermission('booking.read', 'attendance.record')
  get(@Param('id', { schema: uuid }) id: string) {
    return this.bookings.get(id);
  }

  @Post('bookings')
  @RequirePermission('booking.manage')
  create(@Body({ schema: createBookingSchema }) body: CreateBooking) {
    return this.bookings.create(body);
  }

  @Patch('bookings/:id')
  @RequirePermission('booking.manage')
  reschedule(@Param('id', { schema: uuid }) id: string, @Body({ schema: rescheduleSchema }) body: RescheduleBooking) {
    return this.bookings.reschedule(id, body);
  }

  @Post('bookings/:id/cancel')
  @HttpCode(200)
  @RequirePermission('booking.manage')
  cancel(@Param('id', { schema: uuid }) id: string, @Body({ schema: cancelSchema }) body: { reason: string }) {
    return this.bookings.cancel(id, body.reason);
  }

  /** Own lessons with attendance.record, any lesson with attendance.record_any (checked in the service). */
  @Post('bookings/:id/attendance')
  @HttpCode(200)
  @RequireAnyPermission('attendance.record', 'attendance.record_any')
  attendance(@Param('id', { schema: uuid }) id: string, @Body({ schema: attendanceSchema }) body: AttendanceInput) {
    return this.bookings.recordAttendance(id, body);
  }

  @Post('bookings/:id/feedback')
  @HttpCode(200)
  @RequireAnyPermission('attendance.record', 'attendance.record_any')
  feedback(@Param('id', { schema: uuid }) id: string, @Body({ schema: feedbackSchema }) body: FeedbackInput) {
    return this.bookings.recordFeedback(id, body);
  }

  @Get('learners/:id/bookings')
  @RequirePermission('learner.read')
  forLearner(@Param('id', { schema: uuid }) id: string) {
    return this.bookings.forLearner(id);
  }

  @Get('me/bookings')
  @RequirePermission('portal.access')
  mine() {
    return this.bookings.mine();
  }
}
