/** Imported by `next.config.ts`, so no path aliases here. The study pages moved under the Learning tab (#206). */
const OLD = '/:locale(en|bn)/exam/practise/writing/study'
const NEW = '/:locale/exam/practise/learning/writing'

export const oldStudyRedirects = [
  [OLD, NEW],
  [`${OLD}/how`, `${NEW}/how`],
  [`${OLD}/:key`, `${NEW}/letters/:key`],
  [`${OLD}/:key/audio/:sentence`, `${NEW}/letters/:key/audio/:sentence`],
].map(([source, destination]) => ({ destination, permanent: true, source }))
