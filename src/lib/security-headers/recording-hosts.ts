/**
 * The hosts recordings are played from: Wikimedia Commons (words) and Tatoeba (sentences). The one list: the content
 * security policy lets the browser load media from these and no others, and follows no redirect off them.
 */
export const recordingHosts: readonly string[] = ['https://upload.wikimedia.org', 'https://tatoeba.org']

/** For the admin, at the fields that hold a link to a recording. */
export const playsOnlyFrom = `Pages play recordings only from ${recordingHosts.join(' and ')}.`
