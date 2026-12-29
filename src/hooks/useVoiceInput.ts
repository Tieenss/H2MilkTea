'use client';

import { useState, useRef, useCallback, useEffect } from 'react';

type SpeechResultAlternativeLike = { transcript: string };
type SpeechResultLike = {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechResultAlternativeLike;
};
type SpeechEventLike = {
  results: {
    length: number;
    [index: number]: SpeechResultLike;
  };
};
type SpeechErrorEventLike = {
  error?: string;
};
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechErrorEventLike) => void) | null;
  onresult: ((event: SpeechEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

export type VoiceInputMode = 'webspeech' | 'mediarecorder';

export interface UseVoiceInputOptions {
  lang?: string;
  context?: 'pos' | 'customer' | 'general';
  maxDurationSec?: number;
  onInterimTranscript?: (text: string) => void;
  onFinalTranscript: (text: string) => void;
  onError?: (message: string) => void;
}

export function isIOSDevice(userAgent?: string, maxTouchPoints?: number): boolean {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touchPoints =
    maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints || 0 : 0);

  if (!ua) return false;
  if (/iPad|iPhone|iPod/i.test(ua)) return true;
  if (/CriOS|FxiOS|EdgiOS/i.test(ua)) return true;
  // iPadOS Safari giả dạng Mac desktop
  if (/Macintosh/i.test(ua) && touchPoints > 1) return true;
  return false;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    } catch {
      // ignore
    }
  }
  return undefined;
}

function mapMediaErrorMessage(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Bạn chưa cấp quyền Micro. Hãy vào Cài đặt Safari/iPhone để bật Micro cho trang web.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'Không tìm thấy Micro trên thiết bị này.';
  }
  return 'Không thể mở Micro trên thiết bị này. Vui lòng thử lại.';
}

/**
 * Hook nhận diện giọng nói 2 tầng (Hybrid Voice-to-Text):
 * - iPhone / iOS (Safari, Chrome iOS, PWA) hoặc trình duyệt thiếu Web Speech: ghi âm MediaRecorder -> POST /api/ai/transcribe (Gemini).
 * - Desktop / Android Chrome: Web Speech API realtime; tự động chuyển sang MediaRecorder nếu gặp lỗi service-not-allowed / network.
 */
export function useVoiceInput(options: UseVoiceInputOptions) {
  const {
    lang = 'vi-VN',
    context = 'general',
    maxDurationSec = 25,
    onInterimTranscript,
    onFinalTranscript,
    onError,
  } = options;

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [mode, setMode] = useState<VoiceInputMode>('webspeech');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const forceMediaRecorderRef = useRef(false);
  const lastTranscriptRef = useRef('');
  const unmountedRef = useRef(false);

  const onInterimRef = useRef(onInterimTranscript);
  const onFinalRef = useRef(onFinalTranscript);
  const onErrorRef = useRef(onError);
  onInterimRef.current = onInterimTranscript;
  onFinalRef.current = onFinalTranscript;
  onErrorRef.current = onError;

  const clearRecordingTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseMediaStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
  }, []);

  const stopVoice = useCallback(() => {
    clearRecordingTimer();
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        releaseMediaStream();
        setIsRecording(false);
      }
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        recognitionRef.current = null;
        setIsRecording(false);
      }
    }
  }, [clearRecordingTimer, releaseMediaStream]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearRecordingTimer();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
        mediaRecorderRef.current = null;
      }
      releaseMediaStream();
    };
  }, [clearRecordingTimer, releaseMediaStream]);

  const startMediaRecorder = useCallback(async () => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      onErrorRef.current?.('Thiết bị này chưa hỗ trợ ghi âm trên trình duyệt.');
      return;
    }

    setMode('mediarecorder');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      onErrorRef.current?.(mapMediaErrorMessage(err));
      return;
    }

    if (unmountedRef.current) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    mediaStreamRef.current = stream;
    audioChunksRef.current = [];

    const preferredMime = pickSupportedAudioMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
    } catch {
      recorder = new MediaRecorder(stream);
    }

    const actualMimeType = recorder.mimeType || preferredMime || 'audio/mp4';

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        audioChunksRef.current.push(event.data);
      }
    };

    recorder.onerror = () => {
      clearRecordingTimer();
      releaseMediaStream();
      mediaRecorderRef.current = null;
      if (!unmountedRef.current) {
        setIsRecording(false);
        setRecordingSeconds(0);
        onErrorRef.current?.('Có lỗi trong quá trình ghi âm. Vui lòng thử lại.');
      }
    };

    recorder.onstop = async () => {
      clearRecordingTimer();
      releaseMediaStream();
      mediaRecorderRef.current = null;

      if (unmountedRef.current) return;
      setIsRecording(false);
      setRecordingSeconds(0);

      const blob = new Blob(audioChunksRef.current, { type: actualMimeType });
      audioChunksRef.current = [];

      if (blob.size === 0) {
        onErrorRef.current?.('Đoạn ghi âm trống. Bạn hãy bấm giữ và nói lại nhé.');
        return;
      }

      setIsTranscribing(true);
      try {
        const ext = actualMimeType.includes('webm')
          ? 'webm'
          : actualMimeType.includes('ogg')
            ? 'ogg'
            : 'm4a';
        const formData = new FormData();
        formData.append('audio', blob, `voice.${ext}`);
        formData.append('context', context);

        const response = await fetch('/api/ai/transcribe', {
          method: 'POST',
          body: formData,
        });
        const data = await response.json();

        if (unmountedRef.current) return;

        if (!response.ok || !data?.success) {
          onErrorRef.current?.(data?.error || 'Không thể nhận diện giọng nói. Vui lòng thử lại.');
          return;
        }

        const text = String(data.text || '').trim();
        if (!text) {
          onErrorRef.current?.('Không nghe rõ lời nói, bạn hãy nói gần micro hơn nhé.');
          return;
        }

        onFinalRef.current(text);
      } catch {
        if (!unmountedRef.current) {
          onErrorRef.current?.('Lỗi mạng khi gửi đoạn ghi âm. Vui lòng thử lại.');
        }
      } finally {
        if (!unmountedRef.current) {
          setIsTranscribing(false);
        }
      }
    };

    mediaRecorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
    setRecordingSeconds(0);

    timerRef.current = setInterval(() => {
      setRecordingSeconds((prev) => {
        const next = prev + 1;
        if (next >= maxDurationSec) {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            try {
              mediaRecorderRef.current.stop();
            } catch {
              // ignore
            }
          }
        }
        return next;
      });
    }, 1000);
  }, [clearRecordingTimer, context, maxDurationSec, releaseMediaStream]);

  const startWebSpeech = useCallback(() => {
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      void startMediaRecorder();
      return;
    }

    setMode('webspeech');
    lastTranscriptRef.current = '';

    const recognition = new SpeechCtor();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => {
      if (!unmountedRef.current) {
        setIsRecording(true);
        setRecordingSeconds(0);
      }
    };

    recognition.onresult = (event: SpeechEventLike) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const item = event.results[i];
        if (item && item[0]?.transcript) {
          combined += item[0].transcript;
        }
      }
      const trimmed = combined.trim();
      lastTranscriptRef.current = trimmed;
      if (trimmed) {
        onInterimRef.current?.(trimmed);
      }
    };

    recognition.onerror = (event: SpeechErrorEventLike) => {
      const code = event?.error || '';
      recognitionRef.current = null;
      clearRecordingTimer();
      if (unmountedRef.current) return;
      setIsRecording(false);
      setRecordingSeconds(0);

      if (code === 'not-allowed' || code === 'permission-denied') {
        onErrorRef.current?.('Bạn chưa cấp quyền Micro cho trình duyệt.');
        return;
      }

      if (code === 'service-not-allowed' || code === 'network' || code === 'language-not-supported') {
        forceMediaRecorderRef.current = true;
        onErrorRef.current?.('Chuyển sang chế độ ghi âm AI. Vui lòng bấm micro lại để nói.');
        return;
      }

      if (code === 'no-speech') {
        onErrorRef.current?.('Không nghe thấy tiếng nói. Vui lòng thử lại.');
        return;
      }

      if (code !== 'aborted') {
        onErrorRef.current?.('Không nhận diện được giọng nói. Vui lòng thử lại.');
      }
    };

    recognition.onend = () => {
      recognitionRef.current = null;
      clearRecordingTimer();
      if (unmountedRef.current) return;
      setIsRecording(false);
      setRecordingSeconds(0);

      const finalText = lastTranscriptRef.current.trim();
      lastTranscriptRef.current = '';
      if (finalText) {
        onFinalRef.current(finalText);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      forceMediaRecorderRef.current = true;
      void startMediaRecorder();
    }
  }, [clearRecordingTimer, lang, startMediaRecorder]);

  const startOrStopVoice = useCallback(() => {
    if (isTranscribing) return;
    if (isRecording) {
      stopVoice();
      return;
    }

    const useRecorder =
      forceMediaRecorderRef.current ||
      isIOSDevice() ||
      !getSpeechRecognitionCtor();

    if (useRecorder) {
      void startMediaRecorder();
    } else {
      startWebSpeech();
    }
  }, [isRecording, isTranscribing, startMediaRecorder, startWebSpeech, stopVoice]);

  return {
    isRecording,
    isTranscribing,
    recordingSeconds,
    mode,
    startOrStopVoice,
    stopVoice,
  };
}
