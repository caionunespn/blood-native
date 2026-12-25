const SCALES = [2, 3, 4]
const bundled = new WeakMap<object, string>()

export function pictureSources(name: string, files: string[], version?: number) {
  const end = name.lastIndexOf('.')
  const sharper = SCALES.map((scale) => ({ scale, file: `${name.slice(0, end)}@${scale}x${name.slice(end)}` }))
  const found = sharper.filter(({ file }) => files.includes(file))
  const sources = [{ scale: 1, file: name }, ...found].map(({ scale, file }) => ({
    uri: version === undefined ? `assets/${file}` : `assets/${file.split('/').map(encodeURIComponent).join('/')}?${version}`,
    scale,
  }))
  bundled.set(sources, name)
  return sources
}

export function pictureName(sources: { uri?: unknown }[] | undefined): string | undefined {
  return sources && bundled.get(sources)
}
