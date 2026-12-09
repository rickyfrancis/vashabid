import { FakeScheduler } from './fake-scheduler'
import { createFsrsScheduler } from './fsrs-scheduler'
import { describeSchedulerProviderContract } from './scheduler-contract'

describeSchedulerProviderContract('FSRS', () => createFsrsScheduler())
describeSchedulerProviderContract('the fake scheduler', () => new FakeScheduler())
