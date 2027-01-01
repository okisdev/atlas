import { plan } from 'atlas-pipeline/transit';
import { cityFiles } from '../search/transit.ts';

self.onmessage = async (e) => {
  const { from, to, day, minute, sort } = e.data;
  try {
    const [network, times, walks] = await Promise.all([cityFiles.network(), cityFiles.times(), cityFiles.walk()]);
    if (network.version !== times.version) throw new Error('Transit update in progress');
    self.postMessage(plan(network, times, walks, from, to, day, minute, sort));
  } catch {
    self.postMessage(null);
  }
};
