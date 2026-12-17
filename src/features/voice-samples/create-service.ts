import { VoiceSampleFiles } from './files'
import { PayloadVoiceSamples } from './repository'
import { VoiceSampleService } from './service'

export const voiceSampleService = () => new VoiceSampleService(new PayloadVoiceSamples(), new VoiceSampleFiles())
