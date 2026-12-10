import PreferenceControls, { PreferenceStatus } from './PreferenceControls'

export default function AuthLayout({ children }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="flex flex-wrap items-center justify-end gap-x-3 border-b border-hairline bg-paper px-2 py-1.5 sm:px-6">
        <PreferenceStatus />
        <PreferenceControls />
      </header>
      <main className="flex flex-1 items-center justify-center px-4 py-8">{children}</main>
    </div>
  )
}
