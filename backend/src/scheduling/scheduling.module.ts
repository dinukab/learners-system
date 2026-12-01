import { Module } from '@nestjs/common';
import { BookingsController, InstructorsController, VehiclesController } from './scheduling.controller';
import { InstructorsService } from './instructors.service';
import { VehiclesService } from './vehicles.service';
import { BookingsService } from './bookings.service';

@Module({
  controllers: [InstructorsController, VehiclesController, BookingsController],
  providers: [InstructorsService, VehiclesService, BookingsService],
})
export class SchedulingModule {}
