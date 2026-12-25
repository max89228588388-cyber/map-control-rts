// Only the local game document in the AppKit application has this bridge.
const bridge=globalThis.webkit?.messageHandlers?.venets
export const mac=bridge&&((action,data={})=>bridge.postMessage({action,...data}))
