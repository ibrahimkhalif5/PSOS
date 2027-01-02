// Loading message
export function Loading({ label = 'Loading' }) {
  return (
    <p className="loading-state" role="status">
      {label}...
    </p>
  )
}
