import { createObserveModule } from '@nestjs/observe';

/** One call shared by AppModule and main.ts. */
export const { ObserveModule, ObserveInstrument } = createObserveModule();
