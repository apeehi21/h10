import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { MAX_CHAT_LENGTH, type ChatMessage } from '../../shared/protocol.ts';

interface ChatPanelProps {
  messages: ChatMessage[];
  localPlayerId: string;
  targetPlayerName?: string;
  onSend: (text: string) => void;
  onClose: () => void;
}

export function ChatPanel({
  messages,
  localPlayerId,
  targetPlayerName,
  onSend,
  onClose,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || cleaned.length > MAX_CHAT_LENGTH) return;
    onSend(cleaned);
    setDraft('');
  };

  return (
    <div
      className="w-[min(310px,calc(100vw-1.5rem))] max-h-[min(280px,calc(100dvh-10.5rem))] flex flex-col rounded-2xl bg-[#161329]/94 border border-amber-200/25 shadow-2xl overflow-hidden"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between px-3 py-1.5 sm:px-3.5 sm:py-2 border-b border-white/10 shrink-0">
        <span className="font-display text-xs font-semibold text-[#fbf7ef] truncate">
          {targetPlayerName ? `Room Chat · Near ${targetPlayerName}` : 'Room Chat'}
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chat"
          className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div
        ref={listRef}
        className="flex-1 min-h-[72px] overflow-y-auto world-scroll px-3 py-2 space-y-1.5"
      >
        {messages.length === 0 ? (
          <div className="h-full min-h-[96px] flex items-center justify-center text-center px-3 text-xs text-slate-400">
            Say hello! The latest 6 room messages appear here.
          </div>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.playerId === localPlayerId;
            return (
              <div
                key={msg.id}
                className={`px-2.5 py-1.5 rounded-xl text-xs leading-relaxed break-words ${
                  isSelf
                    ? 'bg-amber-400/18 border border-amber-300/25 text-[#fbf7ef]'
                    : 'bg-white/8 text-[#fbf7ef]'
                }`}
              >
                <span
                  className={`font-semibold mr-1 ${
                    isSelf ? 'text-amber-300' : 'text-sky-300'
                  }`}
                >
                  {msg.playerName}:
                </span>
                <span className="whitespace-pre-wrap">{msg.text}</span>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-2 border-t border-white/10 bg-[#100e20] flex items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          maxLength={MAX_CHAT_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a message..."
          autoFocus
          className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-white/8 border border-white/10 text-xs text-[#fbf7ef] placeholder:text-slate-400 focus:outline-none focus:border-amber-300/60"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send message"
          className="w-8 h-8 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#19142c] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
}
