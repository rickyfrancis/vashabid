/**
 * Makes the app icons from the one mark (a serif V on ink blue with the highlighter stroke): `pnpm tsx scripts/generate-icons.ts`.
 * The results are committed; run this only when the mark changes.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const ink = '#284A8A'
const mark = `<rect x="136" y="352" width="240" height="40" rx="8" fill="#F2D27A"/><path d="M120 128h92v18l-30 6 78 190 78-190-30-6v-18h84v18l-26 7-108 254h-24L134 153l-14-7z" fill="#FFFEFB"/>`

/** The rounded tile of the favicon and the standard icons. */
const rounded = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="${ink}"/>${mark}</svg>`
/** Full bleed: iOS rounds the corners itself and a mask cuts them, so the tile must fill the square. */
const bleed = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${ink}"/>${mark}</svg>`
/** Maskable: the mark shrunk into the central 80 % circle (it spans about 80 % of the tile, so scale by 0.78 around the centre). */
const maskable = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="${ink}"/><g transform="translate(256 256) scale(.74) translate(-256 -256)">${mark}</g></svg>`

mkdirSync('public/icons', { recursive: true })
writeFileSync('public/icons/icon.svg', rounded)

const png = (svg: string, size: number, file: string) => sharp(Buffer.from(svg), { density: 384 }).resize(size, size).png().toFile(file)
await png(rounded, 192, 'public/icons/icon-192.png')
await png(rounded, 512, 'public/icons/icon-512.png')
await png(maskable, 512, 'public/icons/icon-maskable-512.png')
await png(bleed, 180, 'public/icons/apple-touch-icon.png')
await png(rounded, 32, 'public/icons/favicon-32.png')
await png(bleed, 150, 'public/icons/mstile-150.png')

// favicon.ico: one 32 px PNG inside an ICO container.
const favicon = await sharp(Buffer.from(rounded), { density: 384 }).resize(32, 32).png().toBuffer()
const header = Buffer.alloc(22)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(1, 4)
header.writeUInt8(32, 6)
header.writeUInt8(32, 7)
header.writeUInt16LE(1, 10) // colour planes
header.writeUInt16LE(32, 12) // bits per pixel
header.writeUInt32LE(favicon.length, 14) // size of the image
header.writeUInt32LE(22, 18) // where it starts
writeFileSync('app/favicon.ico', Buffer.concat([header, favicon]))
