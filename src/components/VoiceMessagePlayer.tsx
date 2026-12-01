import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, Volume2 } from 'lucide-react';

interface VoiceMessagePlayerProps {
  audioDataUrl?: string;
  isLoading?: boolean;
  error?: string;
  fallbackText?: string;
  autoPlay?: boolean;
  onRetry?: () => void;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function cleanSpeechFallback(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`~>]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const WAVE_BARS = [35, 65, 45, 85, 55, 95, 70, 40, 80, 60, 90, 50, 75, 42, 68, 88, 52, 62, 44, 72];

export const VoiceMessagePlayer: React.FC<VoiceMessagePlayerProps> = ({
  audioDataUrl,
  isLoading = false,
  error,
  fallbackText,
  autoPlay = false,
  onRetry,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const autoPlayedUrlRef = useRef<string | null>(null);
  const autoPlayedFallbackRef = useRef<boolean>(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const canUseSpeechFallback =
    !audioDataUrl &&
    Boolean(error) &&
    Boolean(fallbackText?.trim()) &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window;

  const estimatedSpeechDuration = canUseSpeechFallback
    ? Math.max(3, Math.round(cleanSpeechFallback(fallbackText || '').length / 15))
    : 0;

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [audioDataUrl]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeechFallback = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsPlaying(false);
  };

  const startSpeechFallback = () => {
    const spoken = cleanSpeechFallback(fallbackText || '');
    if (!spoken || typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.lang = 'fr-FR';
    const voices = window.speechSynthesis.getVoices();
    const frenchVoice = voices.find((v) => v.lang.toLowerCase().startsWith('fr'));
    if (frenchVoice) {
      utterance.voice = frenchVoice;
    }

    setDuration(estimatedSpeechDuration);
    setCurrentTime(0);
    setIsPlaying(true);

    const startedAt = Date.now();
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
    }
    timerRef.current = window.setInterval(() => {
      const elapsed = (Date.now() - startedAt) / 1000;
      setCurrentTime(Math.min(elapsed, estimatedSpeechDuration));
    }, 250);

    utterance.onend = () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsPlaying(false);
      setCurrentTime(0);
    };
    utterance.onerror = () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setIsPlaying(false);
    };

    window.speechSynthesis.speak(utterance);
  };

  // Auto-play audio as soon as generated audio is ready
  useEffect(() => {
    if (!autoPlay || !audioDataUrl || isLoading) return;
    if (autoPlayedUrlRef.current === audioDataUrl) return;
    const audio = audioRef.current;
    if (!audio) return;

    autoPlayedUrlRef.current = audioDataUrl;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    audio.currentTime = 0;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          setIsPlaying(true);
        })
        .catch(() => {
          setIsPlaying(false);
        });
    } else {
      setIsPlaying(true);
    }
  }, [autoPlay, audioDataUrl, isLoading]);

  // Auto-play browser speech fallback if server audio triggered fallback
  useEffect(() => {
    if (!autoPlay || !canUseSpeechFallback || isLoading) return;
    if (autoPlayedFallbackRef.current) return;
    autoPlayedFallbackRef.current = true;
    startSpeechFallback();
  }, [autoPlay, canUseSpeechFallback, isLoading]);

  const togglePlay = async () => {
    if (canUseSpeechFallback) {
      if (isPlaying) {
        stopSpeechFallback();
        setCurrentTime(0);
        return;
      }
      startSpeechFallback();
      return;
    }

    const audio = audioRef.current;
    if (!audio || !audioDataUrl) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (canUseSpeechFallback) return;
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  if (isLoading) {
    return (
      <div className="mb-3 inline-flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-[#F4F4F4] dark:bg-[#2F2F2F] border border-black/[0.06] dark:border-white/[0.08] text-sm text-[#5D5D5D] dark:text-[#B4B4B4]">
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
        <span>Préparation du message vocal…</span>
      </div>
    );
  }

  if (error && !audioDataUrl && !canUseSpeechFallback) {
    return (
      <div className="mb-3 inline-flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-[#F4F4F4] dark:bg-[#2F2F2F] border border-black/[0.06] dark:border-white/[0.08] text-xs text-[#676767] dark:text-[#9B9B9B]">
        <Volume2 className="w-3.5 h-3.5 shrink-0" />
        <span>Relance vocale</span>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="text-[#0D0D0D] dark:text-white underline cursor-pointer ml-1"
          >
            Réessayer
          </button>
        )}
      </div>
    );
  }

  if (!audioDataUrl && !canUseSpeechFallback) return null;

  const activeDuration = canUseSpeechFallback ? estimatedSpeechDuration : duration;
  const progress = activeDuration > 0 ? currentTime / activeDuration : 0;

  return (
    <div className="mb-3.5 w-full max-w-[380px] rounded-2xl bg-[#F4F4F4] dark:bg-[#2F2F2F] border border-black/[0.06] dark:border-white/[0.08] px-3.5 py-2.5 flex items-center gap-3">
      {audioDataUrl && (
        <audio
          ref={audioRef}
          src={audioDataUrl}
          preload="metadata"
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
        />
      )}

      <button
        type="button"
        onClick={togglePlay}
        title={isPlaying ? 'Mettre en pause' : 'Écouter le message vocal'}
        className="w-9 h-9 rounded-full bg-[#0D0D0D] dark:bg-white text-white dark:text-[#0D0D0D] flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
      >
        {isPlaying ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Progression du message vocal"
          aria-valuemin={0}
          aria-valuemax={Math.round(activeDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className="h-7 flex items-center gap-[3px] cursor-pointer"
        >
          {WAVE_BARS.map((heightPct, idx) => {
            const barRatio = (idx + 1) / WAVE_BARS.length;
            const isPlayed = progress >= barRatio;
            return (
              <span
                key={idx}
                style={{ height: `${heightPct}%` }}
                className={`flex-1 rounded-full transition-colors ${
                  isPlayed
                    ? 'bg-[#0D0D0D] dark:bg-white'
                    : 'bg-black/20 dark:bg-white/25'
                }`}
              />
            );
          })}
        </div>
      </div>

      <span className="text-xs font-mono tabular-nums text-[#5D5D5D] dark:text-[#B4B4B4] shrink-0">
        {isPlaying || currentTime > 0 ? formatTime(currentTime) : formatTime(activeDuration)}
      </span>
    </div>
  );
};
