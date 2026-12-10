export function batchToolFromDiscovered(serverId, tool) {
  return {
    id: `${serverId}.${tool.name}`.replace(/\s+/g, '_').toLowerCase(),
    name: tool.name,
    description: tool.description || '',
    schema: tool.schema || null,
    annotations: tool.annotations || null,
  }
}
