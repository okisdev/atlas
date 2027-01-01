import { plan } from 'atlas-pipeline/transit';
import { cityFiles, transitRegion } from '../search/transit.ts';

self.onmessage = async (e) => {
  const { from, to, day, minute, sort } = e.data;
  try {
    const region = transitRegion(e.data.region);
    if (!region) throw new Error('Unknown transit network');
    const files = cityFiles[region];
    const [network, times, walks] = await Promise.all([files.network(), files.times(), files.walk()]);
    if (network.version !== times.version) throw new Error('Transit update in progress');
    self.postMessage(plan(network, times, walks, from, to, day, minute, sort));
  } catch {
    self.postMessage(null);
  }
};
