/** The bundler turns a sound file into an asset reference (Metro: a number; the web: a URL). */
declare module '*.wav' {
  const asset: number;
  export default asset;
}
