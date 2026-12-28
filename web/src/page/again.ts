/** Loads a part of the page, and again after each wait in seconds. For some seconds a new deployment is not everywhere. */
export async function again<T>(load: () => Promise<T>, waits = [1, 3, 9]): Promise<T> {
  for (const wait of waits)
    try {
      return await load();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    }
  return load();
}
