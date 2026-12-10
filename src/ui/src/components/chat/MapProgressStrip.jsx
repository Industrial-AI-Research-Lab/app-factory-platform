export default function MapProgressStrip({ progress }) {
  if (!Array.isArray(progress) || progress.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5 shrink-0">
      {progress.map(map => (
        <span
          key={map.nodeId}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-node-map-fill border border-node-map-line text-xs text-node-map"
        >
          <span className="font-medium">{map.label}:</span>
          <span>
            {map.done} of {map.total}
          </span>
        </span>
      ))}
    </div>
  )
}
