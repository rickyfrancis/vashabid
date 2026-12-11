/** A false friend as the false friends page shows it (#33). */
export interface FalseFriendViewModel {
  /** The German for what the English look-alike means (*auch* for "also"). */
  englishWordGerman: null | string
  example: null | string
  german: string
  id: number
  means: null | string
  /** The English look-alike it does not mean. */
  notMeans: null | string
  /** Its word page, when it is a published, active list word. */
  wordSlug: null | string
}

export interface FalseFriendsPageViewModel {
  /** In German alphabetical order. */
  falseFriends: FalseFriendViewModel[]
}
