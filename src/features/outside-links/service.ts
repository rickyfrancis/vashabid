import { cleanText } from '@/lib/content'
import { fillOutsideLinks, type OutsideLinkGroup, type OutsideLinkWord } from './fill'
import {
  OutsideLinkTemplateRepository,
  type OutsideLinkTemplateRepositoryPort,
  type StoredOutsideLinkTemplate,
} from './repository'
import { isOutsideLinkKind, type OutsideLinkTemplate } from './templates'

function toTemplate(stored: StoredOutsideLinkTemplate): null | OutsideLinkTemplate {
  const name = cleanText(stored.name)
  const urlPattern = cleanText(stored.urlPattern)
  if (!name || !urlPattern || !isOutsideLinkKind(stored.kind)) return null
  return {
    kind: stored.kind,
    licenseNote: cleanText(stored.licenseNote),
    name,
    note: cleanText(stored.note),
    // Shown unless an editor unticked it.
    shown: stored.shown !== false,
    urlPattern,
  }
}

/** A word's outside links (#28): the editors' templates, filled for the word. */
export class OutsideLinkService {
  constructor(private readonly repository: OutsideLinkTemplateRepositoryPort = new OutsideLinkTemplateRepository()) {}

  async forWord(word: OutsideLinkWord): Promise<OutsideLinkGroup[]> {
    const templates = (await this.repository.findTemplates())
      .map(toTemplate)
      .filter((template) => template !== null)
    return fillOutsideLinks(templates, word)
  }
}
