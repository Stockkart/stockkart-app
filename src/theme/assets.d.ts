// Metro turns a font import into an asset id (a number) that `expo-font` loads. Expo's ambient
// types (`expo-env.d.ts`) declare CSS modules but not fonts, so this file does.
declare module '*.ttf' {
  const asset: number;
  export default asset;
}

// Images: Metro turns them into an asset id that `Image` takes as its `source`.
declare module '*.png' {
  const asset: number;
  export default asset;
}
