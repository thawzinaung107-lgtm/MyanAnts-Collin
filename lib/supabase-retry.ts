/**
 * withRetry — wraps a Supabase (or any async) function with retry logic.
 * Useful for Supabase free-tier cold-start timeouts (TypeError: fetch failed).
 *
 * Usage: wrap ENTIRE server-action functions, not individual queries.
 *
 * @param fn      Async function to execute
 * @param retries Number of retry attempts after first failure (default: 2)
 * @param delay   Milliseconds to wait between retries (default: 1000)
 */
export async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  delay = 1000,
): Promise<T> {
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn()
    } catch (error) {
      if (i === retries) throw error
      await new Promise((r) => setTimeout(r, delay))
    }
  }
  // Unreachable — TypeScript requires an explicit throw
  throw new Error('withRetry: unreachable')
}
