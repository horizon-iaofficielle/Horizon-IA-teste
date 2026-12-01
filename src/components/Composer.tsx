import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, ChevronDown, Monitor, Plus, Square, X } from 'lucide-react';
import type { AttachedImage } from '../types/chat';

interface ComposerProps {
  onSend: (text: string) => void;
  onStop: () => void;
  isStreaming: boolean;
  attachments: AttachedImage[];
  onAddAttachments: (files: FileList) => void;
  onRemoveAttachment: (id: string) => void;
  workMode: boolean;
  onToggleWorkMode: () => void;
  resetSignal?: number;
  autoFocus?: boolean;
}

export const Composer: React.FC<ComposerProps> = React.memo(({
  onSend,
  onStop,
  isStreaming,
  attachments,
  onAddAttachments,
  onRemoveAttachment,
  workMode,
  onToggleWorkMode,
  resetSignal = 0,
  autoFocus = false,
}) => {
  const [text, setText] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const modelMenuRef = useRef<HTMLDivElement>(null);
  const resizeRafRef = useRef<number | null>(null);
  const [modelsOpen, setModelsOpen] = useState(false);

  const canSend = (text.trim().length > 0 || attachments.length > 0) && !isStreaming;

  useEffect(() => {
    if (resetSignal > 0) {
      setText('');
      if (textareaRef.current) {
        textareaRef.current.style.height = '24px';
      }
    }
  }, [resetSignal]);

  useEffect(() => {
    if (autoFocus && typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches) {
      textareaRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    if (!text) {
      el.style.height = '24px';
      return;
    }
    if (resizeRafRef.current !== null) {
      cancelAnimationFrame(resizeRafRef.current);
    }
    resizeRafRef.current = requestAnimationFrame(() => {
      el.style.height = '24px';
      const nextHeight = Math.min(el.scrollHeight, 200);
      el.style.height = `${Math.max(24, nextHeight)}px`;
    });
    return () => {
      if (resizeRafRef.current !== null) {
        cancelAnimationFrame(resizeRafRef.current);
      }
    };
  }, [text]);

  useEffect(() => {
    if (!modelsOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(event.target as Node)) {
        setModelsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setModelsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [modelsOpen]);

  const submitMessage = () => {
    if (!canSend) return;
    const payload = text.trim();
    setText('');
    if (textareaRef.current) {
      textareaRef.current.style.height = '24px';
    }
    onSend(payload);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  return (
    <div className="w-full rounded-[26px] bg-white dark:bg-[#2F2F2F] border border-black/[0.12] dark:border-white/[0.08] shadow-[0_2px_14px_rgba(0,0,0,0.05)] dark:shadow-none px-4 pt-3.5 pb-2.5">
      {/* Attached image previews */}
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2.5 mb-3">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="relative group w-16 h-16 rounded-xl overflow-hidden border border-black/10 dark:border-white/15 bg-[#F4F4F4] dark:bg-[#212121]"
            >
              <img
                src={att.previewUrl}
                alt={att.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => onRemoveAttachment(att.id)}
                title="Retirer l'image"
                className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0D0D0D]/80 text-white flex items-center justify-center hover:bg-[#0D0D0D] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Textarea */}
      <textarea
        ref={textareaRef}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={handleKeyDown}
        enterKeyHint="send"
        placeholder="Poser une question"
        style={{ height: '24px' }}
        className="w-full resize-none bg-transparent text-[15.5px] leading-6 text-[#0D0D0D] dark:text-[#ECECEC] placeholder:text-[#8E8E8E] dark:placeholder:text-[#9B9B9B] focus:outline-none max-h-[200px] overflow-y-auto"
      />

      {/* Bottom Action Bar */}
      <div className="flex items-center justify-between gap-2 mt-2.5">
        {/* Left side: + and Work mode */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onAddAttachments(e.target.files);
                e.target.value = '';
              }
            }}
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Joindre une image"
            className="w-9 h-9 rounded-full border border-black/[0.1] dark:border-white/[0.12] flex items-center justify-center text-[#0D0D0D] dark:text-[#ECECEC] hover:bg-[#F4F4F4] dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleWorkMode}
            aria-pressed={workMode}
            title="Mode Work"
            className={`group/work h-9 px-3 rounded-full border text-[13.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-all duration-150 active:scale-95 ${
              workMode
                ? 'border-[#0285FF]/40 bg-[#E8F3FF] text-[#0285FF] dark:border-[#60A5FA]/40 dark:bg-[#1E3A5F]/50 dark:text-[#60A5FA]'
                : 'border-black/[0.1] dark:border-white/[0.12] text-[#0D0D0D] dark:text-[#ECECEC] hover:bg-[#F4F4F4] dark:hover:bg-white/10'
            }`}
          >
            <Monitor className="w-4 h-4 shrink-0 transition-transform duration-200 group-hover/work:scale-110 group-active/work:scale-90" />
            <span>Work</span>
          </button>
        </div>

        {/* Right side: Modèles mini selector + Send/Stop */}
        <div className="flex items-center gap-2 shrink-0">
          <div ref={modelMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setModelsOpen((prev) => !prev)}
              aria-expanded={modelsOpen}
              aria-haspopup="menu"
              className="h-9 px-3.5 rounded-full border border-black/[0.1] dark:border-white/[0.12] text-[13.5px] font-medium text-[#0D0D0D] dark:text-[#ECECEC] hover:bg-[#F4F4F4] dark:hover:bg-white/10 cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <span>Modèles</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[#5D5D5D] dark:text-[#B4B4B4] transition-transform ${
                  modelsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {modelsOpen && (
              <div
                role="menu"
                className="absolute bottom-full right-0 mb-2 w-48 rounded-2xl bg-white dark:bg-[#2F2F2F] border border-black/[0.1] dark:border-white/[0.12] shadow-[0_8px_24px_rgba(0,0,0,0.12)] dark:shadow-[0_8px_24px_rgba(0,0,0,0.45)] p-1.5 z-40"
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked="true"
                  onClick={() => setModelsOpen(false)}
                  className="w-full px-3 py-2 rounded-xl flex items-center justify-between text-left text-[13.5px] font-medium text-[#0D0D0D] dark:text-[#ECECEC] bg-[#F4F4F4] dark:bg-white/[0.08] cursor-pointer"
                >
                  <span className="inline-flex items-baseline">
                    <span>Horizon IA</span>
                    <svg
                      viewBox="0 0 10 14"
                      aria-hidden="true"
                      className="inline-block h-[0.72em] w-[0.52em] align-baseline ml-[0.5px]"
                    >
                      <polygon points="0.6,0 2.75,0 9.4,14 7.25,14" fill="currentColor" />
                    </svg>
                  </span>
                  <Check className="w-3.5 h-3.5 text-[#0D0D0D] dark:text-white shrink-0" />
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled
                  aria-disabled="true"
                  title="Bientôt disponible"
                  className="w-full mt-0.5 px-3 py-2 rounded-xl flex items-center justify-between text-left text-[13.5px] font-medium text-[#8E8E8E] dark:text-[#8E8E8E] opacity-60 cursor-not-allowed"
                >
                  <span>jscode</span>
                </button>
              </div>
            )}
          </div>

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              title="Arrêter la génération"
              className="w-9 h-9 rounded-full bg-[#0D0D0D] dark:bg-white text-white dark:text-[#0D0D0D] flex items-center justify-center hover:opacity-90 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              onClick={submitMessage}
              disabled={!canSend}
              title="Envoyer"
              className={`w-9 h-9 rounded-full flex items-center justify-center ${
                canSend
                  ? 'bg-[#0D0D0D] dark:bg-white text-white dark:text-[#0D0D0D] hover:opacity-90 cursor-pointer'
                  : 'bg-[#D7D7D7] dark:bg-[#676767] text-white dark:text-[#2F2F2F] cursor-not-allowed'
              }`}
            >
              <ArrowUp className="w-4.5 h-4.5 stroke-[2.2]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
