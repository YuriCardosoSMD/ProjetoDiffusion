import { useSyncExternalStore } from 'react';

interface AudioSnapshot {
  activeId: string | null;
  slow: boolean;
  ttsSupported: boolean;
}

class AudioManager {
  private activeId: string | null = null;
  private slow = false;
  private currentAudio: HTMLAudioElement | null = null;
  private enVoice: SpeechSynthesisVoice | null = null;
  private playToken = 0;
  private listeners = new Set<() => void>();
  private snapshot: AudioSnapshot;

  readonly ttsSupported: boolean =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  constructor() {
    this.snapshot = {
      activeId: this.activeId,
      slow: this.slow,
      ttsSupported: this.ttsSupported,
    };
    if (this.ttsSupported) {
      this.pickVoice();
      window.speechSynthesis.onvoiceschanged = () => this.pickVoice();
    }
  }

  private pickVoice() {
    try {
      const voices = window.speechSynthesis.getVoices();
      this.enVoice =
        voices.find((v) => /^en[-_]US/i.test(v.lang)) ??
        voices.find((v) => /^en/i.test(v.lang)) ??
        null;
    } catch {
      this.enVoice = null;
    }
  }

  private emit() {
    this.snapshot = {
      activeId: this.activeId,
      slow: this.slow,
      ttsSupported: this.ttsSupported,
    };
    this.listeners.forEach((l) => l());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): AudioSnapshot => this.snapshot;

  toggleSlow = () => {
    this.slow = !this.slow;
    this.emit();
  };

  stop = () => {
    this.playToken++;
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
    if (this.ttsSupported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (this.activeId !== null) {
      this.activeId = null;
      this.emit();
    }
  };

  private speakTts(id: string, text: string, rate: number) {
    if (!this.ttsSupported || !text) {
      this.activeId = null;
      this.emit();
      return;
    }
    const token = ++this.playToken;
    this.activeId = id;
    this.emit();

    const parts = text.match(/[^.!?]+[.!?]*/g) ?? [text];
    parts.forEach((part, idx) => {
      const u = new SpeechSynthesisUtterance(part.trim());
      u.lang = 'en-US';
      if (this.enVoice) u.voice = this.enVoice;
      u.rate = rate;
      if (idx === parts.length - 1) {
        const finish = () => {
          if (this.playToken === token) {
            this.activeId = null;
            this.emit();
          }
        };
        u.onend = finish;
        u.onerror = finish;
      }
      window.speechSynthesis.speak(u);
    });
  }

  play = (id: string, sayText: string, audioSrc?: string) => {
    this.stop();
    const ttsRate = this.slow ? 0.6 : 0.85;

    if (audioSrc && typeof window !== 'undefined' && typeof window.Audio === 'function') {
      const audio = new window.Audio(audioSrc);
      this.currentAudio = audio;
      audio.playbackRate = this.slow ? 0.6 : 1.0;
      const token = ++this.playToken;
      this.activeId = id;
      this.emit();

      let fellBack = false;
      const fallback = () => {
        if (fellBack) return;
        fellBack = true;
        if (this.currentAudio === audio) this.currentAudio = null;
        if (this.playToken === token) {
          this.speakTts(id, sayText, ttsRate);
        }
      };

      audio.addEventListener('ended', () => {
        if (this.currentAudio === audio) this.currentAudio = null;
        if (this.playToken === token) {
          this.activeId = null;
          this.emit();
        }
      });
      audio.addEventListener('error', fallback);

      try {
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.then(undefined, fallback);
        }
      } catch {
        fallback();
      }
      return;
    }

    this.speakTts(id, sayText, ttsRate);
  };
}

export const audioManager = new AudioManager();

export function useAudioPlayer() {
  const snap = useSyncExternalStore(
    audioManager.subscribe,
    audioManager.getSnapshot,
    audioManager.getSnapshot,
  );
  return {
    activeId: snap.activeId,
    slow: snap.slow,
    ttsSupported: snap.ttsSupported,
    play: audioManager.play,
    stop: audioManager.stop,
    toggleSlow: audioManager.toggleSlow,
  };
}
