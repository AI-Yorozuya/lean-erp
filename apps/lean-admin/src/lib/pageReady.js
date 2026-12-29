const HOLD_MS = 250

export const pageReady = (loading) => Promise.race([loading, new Promise((done) => setTimeout(done, HOLD_MS))])
