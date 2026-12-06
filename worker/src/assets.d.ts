// PNGs are bundled as raw bytes (see "rules" in wrangler.jsonc)
declare module '*.png' {
  const bytes: ArrayBuffer;
  export default bytes;
}
