export interface Recording {
  samples: Float32Array;
  sampleRate: number;
  /** What the browser says it really does to the sound, which may differ from what was asked. */
  track: MediaTrackSettings;
  /** True when the phone cut the sound off: screen lock, a call, another app. */
  interrupted: boolean;
}

export interface Capture {
  stop(): Recording;
}

/**
 * Starts recording the unprocessed microphone. Calls `onInterrupted` once if the phone takes the audio away; the caller then stops.
 */
export async function startCapture(onLevel: (peak: number) => void, onInterrupted: () => void): Promise<Capture> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  const track = stream.getAudioTracks()[0]!;
  const context = new AudioContext();
  const blocks: Float32Array[] = [];
  const events = new AbortController();
  let lock: WakeLockSentinel | undefined;
  let interrupted = false;
  let firstBlockAt = 0;

  const close = () => {
    events.abort();
    track.stop();
    void context.close();
    void lock?.release();
  };
  const interrupt = () => {
    if (interrupted || events.signal.aborted) return;
    interrupted = true;
    onInterrupted();
  };

  try {
    await context.audioWorklet.addModule('./capture-worklet.js');
    // Safari can leave this pending for ever instead of failing.
    await Promise.race([context.resume(), new Promise((_, reject) => setTimeout(reject, 3000, new Error('the phone gave no answer. Tap Record again.')))]);
    const node = new AudioWorkletNode(context, 'capture', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
    node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      firstBlockAt ||= performance.now();
      blocks.push(data);
      onLevel(data.reduce((max, v) => Math.max(max, Math.abs(v)), 0));
    };
    context.createMediaStreamSource(stream).connect(node);
    // Keeps the screen on, since locking it stops the microphone. Failing here is no reason not to record.
    lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
  } catch (error) {
    close();
    throw error;
  }

  const { signal } = events;
  context.addEventListener('statechange', () => { if (context.state !== 'running') interrupt(); }, { signal });
  track.addEventListener('mute', interrupt, { signal });
  track.addEventListener('ended', interrupt, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) interrupt(); }, { signal });

  return {
    stop() {
      const { sampleRate } = context;
      const settings = track.getSettings();
      close();
      const samples = new Float32Array(blocks.reduce((sum, b) => sum + b.length, 0));
      let at = 0;
      for (const block of blocks) {
        samples.set(block, at);
        at += block.length;
      }
      // A stall that no event announced still shows as less sound than time.
      const missing = (performance.now() - firstBlockAt) / 1000 - samples.length / sampleRate;
      return { samples, sampleRate, track: settings, interrupted: interrupted || (blocks.length > 0 && missing > 0.5) };
    },
  };
}
