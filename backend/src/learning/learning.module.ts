import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CoursesController, LessonsController } from './learning.controller';
import { CoursesService } from './courses.service';
import { StudyService } from './study.service';

@Module({
  imports: [AuthModule],
  controllers: [CoursesController, LessonsController],
  providers: [CoursesService, StudyService],
})
export class LearningModule {}
