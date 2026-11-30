import type { SVGProps } from 'react'

type IconName = 'board' | 'bot' | 'code' | 'plus' | 'arrow' | 'search' | 'git' | 'clock' | 'check' | 'alert' | 'close' | 'send' | 'copy' | 'logout' | 'menu' | 'refresh' | 'users' | 'user'

const paths: Record<IconName, string> = {
  board: 'M4 5.5h16v13H4zM4 10h16M9 10v8.5M15 10v8.5',
  bot: 'M7 8h10a2 2 0 0 1 2 2v7H5v-7a2 2 0 0 1 2-2Zm5-4v4M9 13h.01M15 13h.01M9 16h6',
  code: 'm8 8-4 4 4 4M16 8l4 4-4 4M13 5l-2 14',
  plus: 'M12 5v14M5 12h14',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  search: 'm20 20-3.5-3.5M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13Z',
  git: 'M6 3v12a3 3 0 0 0 3 3h9M6 7h6a3 3 0 0 1 3 3v8M6 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm12-8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5l3 2',
  check: 'm5 12 4 4L19 6',
  alert: 'M12 3 2.5 20h19L12 3Zm0 6v5m0 3h.01',
  close: 'M6 6l12 12M18 6 6 18',
  send: 'm4 4 16 8-16 8 3-8-3-8Zm3 8h13',
  copy: 'M9 9h10v10H9zM5 15H4V5h10v1',
  logout: 'M10 5H5v14h5M14 8l4 4-4 4M8 12h10',
  menu: 'M4 7h16M4 12h16M4 17h16',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 5v6h-6',
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm7.5 8v-1a4 4 0 0 0-3-3.9M15 3.1a3.5 3.5 0 0 1 0 6.8',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm7 9v-1a5 5 0 0 0-5-5h-4a5 5 0 0 0-5 5v1',
}

export function Icon({ name, ...props }: { name: IconName } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d={paths[name]} />
    </svg>
  )
}
