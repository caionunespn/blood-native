const SCALES = [2, 3, 4]

export function pictureSources(name: string, files: string[], version?: number) {
  const end = name.lastIndexOf('.')
  const sharper = SCALES.map((scale) => ({ scale, file: `${name.slice(0, end)}@${scale}x${name.slice(end)}` }))
  const found = sharper.filter(({ file }) => files.includes(file))
  return [{ scale: 1, file: name }, ...found].map(({ scale, file }) => ({
    uri: version === undefined ? `assets/${file}` : `assets/${file.split('/').map(encodeURIComponent).join('/')}?${version}`,
    scale,
  }))
}

export function pictureName(sources: { uri?: unknown }[] | undefined): string | undefined {
  const uri = sources?.[0]?.uri
  return typeof uri === 'string' && uri.startsWith('assets/') ? uri.slice(7) : undefined
}
