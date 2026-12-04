// Synthesised sound only: every effect is an oscillator or filtered noise built with the
// WebAudio API, so the game needs no audio files and makes no network request. The context
// is created on the first user gesture (browsers block sound before one); every call is
// guarded, so a page that never gets a gesture, or a headless screenshot run, stays silent
// instead of throwing. M mutes the master gain.

export function createAudio() {
  let context = null;
  let master = null;
  let muted = false;
  let drone = null;

  function ensure() {
    if (context !== null) return true;
    try {
      const AudioContext = window.AudioContext ?? window.webkitAudioContext;
      if (AudioContext === undefined) return false;
      context = new AudioContext();
      master = context.createGain();
      master.gain.value = muted ? 0 : 0.5;
      master.connect(context.destination);
    } catch {
      return false;
    }
    return true;
  }

  /** Call from a user gesture: unlocks sound and starts the quiet ambient drone. */
  function unlock() {
    if (!ensure()) return;
    if (context.state === 'suspended') context.resume().catch(() => {});
    if (drone !== null) return;
    try {
      const gain = context.createGain();
      gain.gain.value = 0.035;
      gain.connect(master);
      const first = context.createOscillator();
      first.type = 'sine';
      first.frequency.value = 55;
      first.connect(gain);
      const second = context.createOscillator();
      second.type = 'sine';
      second.frequency.value = 82.5;
      second.connect(gain);
      first.start();
      second.start();
      drone = { gain, first, second };
    } catch {
      drone = null;
    }
  }

  function tone(freqStart, freqEnd, seconds, type, volume, when) {
    if (!ensure() || muted) return;
    try {
      const start = context.currentTime + (when ?? 0);
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(freqStart, start);
      oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), start + seconds);
      const gain = context.createGain();
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + seconds);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(start);
      oscillator.stop(start + seconds + 0.05);
    } catch {
      // Sound is garnish: a failure here must never break the game.
    }
  }

  function noise(seconds, volume, lowpass) {
    if (!ensure() || muted) return;
    try {
      const start = context.currentTime;
      const length = Math.max(1, Math.floor(context.sampleRate * seconds));
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let index = 0; index < length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / length);
      const source = context.createBufferSource();
      source.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpass;
      const gain = context.createGain();
      gain.gain.value = volume;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      source.start(start);
    } catch {
      // Sound is garnish: a failure here must never break the game.
    }
  }

  return {
    unlock,
    /** True when sound is off. */
    isMuted() {
      return muted;
    },
    setMuted(value) {
      muted = value;
      if (master !== null) master.gain.value = muted ? 0 : 0.5;
    },
    /** The short blip as a scan ticks toward completion. */
    scanTick(progress) {
      tone(660 + progress * 440, 660 + progress * 440, 0.07, 'sine', 0.12);
    },
    /** The rising chime when a planet's scan completes. */
    discover() {
      tone(523, 523, 0.18, 'triangle', 0.22);
      tone(659, 659, 0.18, 'triangle', 0.22, 0.12);
      tone(784, 784, 0.3, 'triangle', 0.24, 0.24);
    },
    /** The soft chime when an ore chunk is collected. */
    pickup() {
      tone(880, 1320, 0.12, 'sine', 0.16);
    },
    /** The dull thud of a collision. */
    hit() {
      noise(0.25, 0.4, 400);
      tone(120, 50, 0.25, 'sawtooth', 0.18);
    },
    /** The low alarm when the hull is heating near the star. */
    heatAlarm() {
      tone(220, 180, 0.3, 'square', 0.08);
    },
    /** The click when a nav target is set. */
    navSet() {
      tone(440, 440, 0.06, 'sine', 0.1);
    },
    /** The fanfare when the survey is complete. */
    win() {
      tone(523, 523, 0.2, 'triangle', 0.22);
      tone(659, 659, 0.2, 'triangle', 0.22, 0.15);
      tone(784, 784, 0.2, 'triangle', 0.22, 0.3);
      tone(1047, 1047, 0.45, 'triangle', 0.24, 0.45);
    },
    /** The low falling tone of a lost game. */
    lose() {
      tone(330, 110, 0.8, 'sawtooth', 0.14);
    },
  };
}
