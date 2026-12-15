import { afterEach, describe, expect, it, vi } from 'vitest'
import { YouTubeController } from './player'

// The real IFrame player only gets its methods when onReady fires.
function installFakeYT() {
  let fireReady = () => {}
  const methods = {
    playVideo: vi.fn(),
    pauseVideo: vi.fn(),
    setVolume: vi.fn(),
    getPlayerState: vi.fn(() => 1),
    getVolume: vi.fn(() => 60),
    isMuted: vi.fn(() => false),
    destroy: vi.fn(),
  }
  class Player {
    constructor(_el: HTMLElement, options: { events: { onReady: () => void } }) {
      fireReady = () => {
        Object.assign(this, methods)
        options.events.onReady()
      }
    }
  }
  // Tests run without a browser: a minimal window and document are enough here.
  vi.stubGlobal('window', {
    YT: { Player },
    setTimeout: () => 0,
    clearTimeout: () => {},
  })
  return { methods, ready: () => fireReady() }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const container = { appendChild: () => {} } as unknown as HTMLElement
vi.stubGlobal('document', { createElement: () => ({}) })

describe('YouTubeController before the player is ready', () => {
  it('answers voice commands without throwing while the player loads', async () => {
    const yt = installFakeYT()
    const controller = new YouTubeController(container, {
      onAutoplayBlocked: vi.fn(),
      onEnded: vi.fn(),
    })
    const playing = controller.play('abc')
    await Promise.resolve()

    expect(controller.isPlaying()).toBe(false)
    expect(controller.isMuted()).toBe(false)
    expect(() => {
      controller.duck()
      controller.pause()
      controller.seek(10)
      controller.setVolume(40)
    }).not.toThrow()

    yt.ready()
    await playing
    expect(yt.methods.playVideo).toHaveBeenCalled()
    expect(controller.isPlaying()).toBe(true)
    controller.destroy()
  })
})
