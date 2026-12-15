/** One outside source of Wörter's content on the sources page (#97, ADR 0007). */
export interface SourceViewModel {
  /** Who to credit, in the source's own words. */
  attribution: null | string
  id: number
  /** The import key, which the description of its use is kept by; null for a source added in Vashabid. */
  key: null | string
  /** The license in the source's own words. */
  license: null | string
  name: string
  url: null | string
}

export interface SourcesPageViewModel {
  sources: SourceViewModel[]
}
