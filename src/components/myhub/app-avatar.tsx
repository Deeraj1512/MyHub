'use client'

import { appIconUrl } from '@/lib/client-utils'

// Deterministic gradient per app name, so the letter tile is always the same color for the same app
const GRADIENTS = [
  'from-teal-500 to-emerald-700',
  'from-amber-400 to-orange-600',
  'from-rose-400 to-pink-600',
  'from-violet-400 to-purple-700',
  'from-cyan-400 to-teal-600',
  'from-lime-400 to-green-600',
  'from-fuchsia-400 to-rose-600',
]

function gradientFor(name: string): string {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  return GRADIENTS[hash % GRADIENTS.length]
}

interface AppAvatarProps {
  appId: string
  name: string
  hasIcon: boolean
  /** bump to force the browser to reload the picture after a change */
  bust?: number
  /** sizing + rounding classes, e.g. "size-10 rounded-xl" */
  className?: string
  /** font size classes for the letter tile */
  textClassName?: string
}

// Shows the app's profile pic, or a colorful initial-letter tile when none is set
export function AppAvatar({
  appId,
  name,
  hasIcon,
  bust = 0,
  className = 'size-10 rounded-xl',
  textClassName = 'text-base',
}: AppAvatarProps) {
  if (hasIcon) {
    return (
      <img
        src={appIconUrl(appId, bust)}
        alt={`${name} profile pic`}
        className={`${className} shrink-0 object-cover bg-muted`}
        loading="lazy"
      />
    )
  }
  return (
    <div
      aria-hidden
      className={`${className} ${textClassName} shrink-0 bg-gradient-to-br ${gradientFor(name)} text-white flex items-center justify-center font-bold select-none`}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </div>
  )
}
