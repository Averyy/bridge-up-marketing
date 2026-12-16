const breaksTransient = (agent) => {
  if (!/AppleWebKit\//.test(agent) || /Chrome\/|Chromium\/|Android/.test(agent)) return false
  const v = /Version\/(\d+)(?:\.(\d+))?/.exec(agent)
  if (!v) return true
  return +v[1] === 27 && +(v[2] ?? 0) >= 1
}

export function avoidTransient(agent = navigator.userAgent, scope = globalThis) {
  if (scope.GPUTextureUsage?.TRANSIENT_ATTACHMENT === undefined || !breaksTransient(agent)) return
  scope.GPUTextureUsage = Object.fromEntries(Object.entries(scope.GPUTextureUsage).filter(([name]) => name !== 'TRANSIENT_ATTACHMENT'))
}
