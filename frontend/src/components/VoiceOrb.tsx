import type { Status } from '../hooks/useRaddan'

/**
 * Animated orb that shows Raddan's state at a glance (spec 001, CA-03.4).
 * Decorative: the same state is announced in text by the status pill (role="status").
 */
export function VoiceOrb({ status, size = 'large' }: { status: Status; size?: 'large' | 'small' }) {
  return (
    <div className={`orb orb-${size} orb-${status}`} aria-hidden="true">
      <span className="orb-ring orb-ring-1" />
      <span className="orb-ring orb-ring-2" />
      <span className="orb-core" />
    </div>
  )
}
