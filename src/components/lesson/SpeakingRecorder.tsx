import { useEffect, useRef, useState } from 'react';
import { Download, Mic, Square } from 'lucide-react';
import { Button } from '@/components/ui';

const REC_FORMATS = [
  { mime: 'audio/webm;codecs=opus', ext: '.webm' },
  { mime: 'audio/webm', ext: '.webm' },
  { mime: 'audio/mp4', ext: '.m4a' },
  { mime: 'audio/ogg;codecs=opus', ext: '.ogg' },
  { mime: 'audio/ogg', ext: '.ogg' },
];

export interface SpeakingRecorderProps {
  activityId: string;
}

export function SpeakingRecorder({ activityId }: SpeakingRecorderProps) {
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState('');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [fileExt, setFileExt] = useState('.webm');

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const urlRef = useRef<string | null>(null);

  const canRecord =
    typeof window !== 'undefined' &&
    typeof window.navigator?.mediaDevices?.getUserMedia === 'function' &&
    typeof window.MediaRecorder === 'function';

  const cleanupStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      cleanupStream();
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, []);

  if (!canRecord) return null;

  const stopRecording = () => {
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    setRecording(false);
  };

  const startRecording = async () => {
    if (recording) return;
    try {
      const stream = await window.navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      let chosen: { mime: string; ext: string } | null = null;
      if (typeof MediaRecorder.isTypeSupported === 'function') {
        chosen = REC_FORMATS.find((f) => MediaRecorder.isTypeSupported(f.mime)) ?? null;
      }

      const rec = chosen ? new MediaRecorder(stream, { mimeType: chosen.mime }) : new MediaRecorder(stream);
      recorderRef.current = rec;
      const chunks: Blob[] = [];
      const ext = chosen?.ext ?? '.webm';

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      rec.onstop = () => {
        cleanupStream();
        if (chunks.length) {
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          if (urlRef.current) URL.revokeObjectURL(urlRef.current);
          const nextUrl = URL.createObjectURL(blob);
          urlRef.current = nextUrl;
          setFileExt(ext);
          setAudioUrl(nextUrl);
          setStatus('Gravação pronta. Ouça abaixo ou baixe o arquivo.');
        } else {
          setStatus('Nenhum áudio capturado. Tente novamente.');
        }
        setRecording(false);
      };

      rec.start();
      setRecording(true);
      setStatus('Gravando… fale perto do microfone e clique em Parar quando terminar.');
    } catch {
      cleanupStream();
      setStatus('Não foi possível acessar o microfone. Verifique a permissão do navegador.');
      setRecording(false);
    }
  };

  return (
    <div className="mt-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-alt)]/70 p-4">
      <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
        Prática oral (gravação opcional neste aparelho)
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={recording ? 'danger' : 'secondary'}
          onClick={() => (recording ? stopRecording() : void startRecording())}
        >
          {recording ? (
            <>
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              Parar gravação
            </>
          ) : (
            <>
              <Mic className="h-3.5 w-3.5" aria-hidden="true" />
              Gravar minha fala
            </>
          )}
        </Button>

        {audioUrl && (
          <a
            href={audioUrl}
            download={`diffusion-${activityId}${fileExt}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--color-border-hover)] bg-[var(--color-surface)] px-3 text-xs font-semibold text-[var(--color-primary)] hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Baixar áudio ({fileExt.replace('.', '').toUpperCase()})
          </a>
        )}
      </div>

      {status && (
        <p role="status" className="mt-2 text-xs text-slate-600">
          {status}
        </p>
      )}

      {audioUrl && (
        <audio src={audioUrl} controls className="mt-3 h-9 w-full max-w-md" />
      )}
    </div>
  );
}
