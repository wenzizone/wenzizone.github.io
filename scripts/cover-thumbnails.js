'use strict'

// Generate list thumbnails from local post covers using hexo-minify's WebP encoder.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')
const { createRequire } = require('module')
const minifyRequire = createRequire(require.resolve('hexo-minify'))
const webp = minifyRequire('imagemin-webp')({ quality: 70, resize: { width: 480, height: 0 } })
const thumbnailPath = src => `/images/cover-thumbnails/${crypto.createHash('sha256').update(src).digest('hex').slice(0, 20)}.webp`
const localCover = src => {
  if (typeof src !== 'string' || !/^\/images\/[^?#]+\.(?:png|jpe?g)$/i.test(src)) return null
  const file = path.resolve(hexo.source_dir, '.' + src)
  const imageDir = path.resolve(hexo.source_dir, 'images') + path.sep
  return file.startsWith(imageDir) && fs.existsSync(file) ? file : null
}

hexo.extend.generator.register('cover_thumbnails', async locals => {
  const covers = [...new Set(locals.posts.toArray().map(post => post.cover).filter(localCover))]
  return Promise.all(covers.map(async src => ({
    path: thumbnailPath(src).slice(1),
    data: await webp(await fs.promises.readFile(localCover(src)))
  })))
})

hexo.extend.filter.register('after_render:html', html => html.replace(/<img\b[^>]*>/gi, tag => {
  if (!/\bclass\s*=\s*(?:["'][^"']*\bpost-bg\b[^"']*["']|post-bg(?:\s|>))/i.test(tag)) return tag
  return tag.replace(/(\b(?:src|data-lazy-src)\s*=\s*["']?)(\/images\/[^\s"'>]+\.(?:png|jpe?g))/gi,
    (match, prefix, src) => localCover(src) ? prefix + thumbnailPath(src) : match)
}), 20)
