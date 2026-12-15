// Controls the official YouTube IFrame player (spec 002, RF-10) with ducking (CA-08.2).

interface YTPlayer {
  loadVideoById(videoId: string): void
  playVideo(): void
  pauseVideo(): void
  stopVideo(): void
  setVolume(volume: number): void
  getVolume(): number
  isMuted(): boolean
  mute(): void
  unMute(): void
  seekTo(seconds: number, allowSeekAhead: boolean): void
  getCurrentTime(): number
  getPlayerState(): number
  destroy(): void
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string
      width: string
      height: string
      playerVars: Record<string, string | number>
      events: {
        onReady: () => void
        onStateChange: (event: { data: number }) => void
      }
    },
  ) => YTPlayer
}

declare global {
  interface Window {
    YT?: YTNamespace
    onYouTubeIframeAPIReady?: () => void
  }
}

const PLAYING = 1
const BUFFERING = 3
const ENDED = 0
const DUCK_RATIO = 0.2
const AUTOPLAY_CHECK_MS = 3000
export const DEFAULT_VOLUME = 60 // CA-08.4

let apiPromise: Promise<YTNamespace> | null = null

function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  apiPromise ??= new Promise((resolve) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT as YTNamespace)
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    document.head.appendChild(script)
  })
  return apiPromise
}

export interface PlayerEvents {
  onAutoplayBlocked: () => void
  onEnded: () => void
}

export class YouTubeController {
  private player: YTPlayer | null = null
  private ready: Promise<void> | null = null
  // The player answers commands only after onReady: before that its methods do not exist yet.
  private live: YTPlayer | null = null
  private volume = DEFAULT_VOLUME // what the user chose; ducking never overwrites it
  private ducked = false
  private autoplayTimer: number | undefined
  private readonly container: HTMLElement
  private readonly events: PlayerEvents

  constructor(container: HTMLElement, events: PlayerEvents) {
    this.container = container
    this.events = events
  }

  async play(videoId: string): Promise<void> {
    if (!this.player) {
      const YT = await loadApi()
      const host = document.createElement('div')
      this.container.appendChild(host)
      this.ready = new Promise((resolve) => {
        this.player = new YT.Player(host, {
          videoId,
          width: '100%',
          height: '100%',
          playerVars: { autoplay: 1, rel: 0, playsinline: 1, hl: 'es', cc_lang_pref: 'es' },
          events: {
            onReady: () => {
              this.live = this.player
              this.applyVolume()
              this.live?.playVideo()
              resolve()
            },
            onStateChange: ({ data }) => {
              if (data === ENDED) this.events.onEnded()
            },
          },
        })
      })
      await this.ready
    } else {
      await this.ready
      this.volume = this.userVolume() // keep a volume changed with the mouse for the next video
      this.player.loadVideoById(videoId)
      this.applyVolume()
    }
    this.checkAutoplay()
  }

  pause(): void {
    window.clearTimeout(this.autoplayTimer) // a pause on purpose is not a blocked autoplay
    this.live?.pauseVideo()
  }

  resume(): void {
    this.live?.playVideo()
    this.checkAutoplay()
  }

  close(): void {
    window.clearTimeout(this.autoplayTimer)
    this.live?.stopVideo()
    this.ducked = false
  }

  setVolume(volume: number): void {
    this.volume = volume
    this.live?.unMute()
    this.applyVolume()
  }

  setMuted(muted: boolean): void {
    if (muted) this.live?.mute()
    else this.live?.unMute()
  }

  seek(deltaSeconds: number): void {
    if (!this.live) return
    this.live.seekTo(Math.max(0, this.live.getCurrentTime() + deltaSeconds), true)
  }

  isPlaying(): boolean {
    return this.live?.getPlayerState() === PLAYING
  }

  /** The volume the user chose, including changes made with the player's own controls (CA-08.5). */
  userVolume(): number {
    if (this.ducked || !this.live) return this.volume
    return this.live.getVolume()
  }

  isMuted(): boolean {
    return this.live?.isMuted() ?? false
  }

  /** Lowers the volume while the user talks to Raddan (CA-08.2). */
  duck(): void {
    if (this.ducked || !this.isPlaying()) return
    // Remember the real volume first: the companion may have changed it with the mouse.
    this.volume = this.userVolume()
    this.ducked = true
    this.applyVolume()
  }

  unduck(): void {
    if (!this.ducked) return
    this.ducked = false
    this.applyVolume()
  }

  destroy(): void {
    window.clearTimeout(this.autoplayTimer)
    this.live?.destroy() // before onReady there is no destroy() yet
    this.player = null
    this.live = null
  }

  private applyVolume(): void {
    this.live?.setVolume(Math.round(this.ducked ? this.volume * DUCK_RATIO : this.volume))
  }

  // Chrome may refuse to start a video with sound if nobody touched the page (spec 002, section 6).
  private checkAutoplay(): void {
    window.clearTimeout(this.autoplayTimer)
    this.autoplayTimer = window.setTimeout(() => {
      const state = this.live?.getPlayerState()
      if (state !== PLAYING && state !== BUFFERING) this.events.onAutoplayBlocked()
    }, AUTOPLAY_CHECK_MS)
  }
}
