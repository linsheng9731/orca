// Standalone SPA reanimated shim: re-exports reanimated-page.mjs plus FadeIn/FadeOut stubs.
export * from '../../web-entry/reanimated-page.mjs'
export { default } from '../../web-entry/reanimated-page.mjs'

function makeLayoutAnimationStub() {
  const stub = {
    duration: () => stub,
    delay: () => stub,
    easing: () => stub,
    springify: () => stub,
    damping: () => stub,
    stiffness: () => stub,
    mass: () => stub,
    withCallback: () => stub,
    reduceMotion: () => stub,
    build: () => () => ({ initialValues: {}, animations: {} })
  }
  return stub
}

export const FadeIn = makeLayoutAnimationStub()
export const FadeOut = makeLayoutAnimationStub()
