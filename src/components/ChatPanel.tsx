import { useEffect, useRef, useState } from 'react';
import { Send, X } from 'lucide-react';
import { MAX_CHAT_LENGTH, type ChatMessage } from '../../shared/protocol.ts';

interface ChatPanelProps {
  messages: ChatMessage[];
  localPlayerId: string;
  onSend: (text: string) => void;
  onClose: () => void;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function ChatPanel({
  messages,
  localPlayerId,
  onSend,
  onClose,
}: ChatPanelProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned || cleaned.length > MAX_CHAT_LENGTH) return;
    onSend(cleaned);
    setDraft('');
  };

  return (
    <div className="w-[min(340px,90vw)] h-[min(360px,54vh)] flex flex-col rounded-2xl bg-[#161329]/92 border border-amber-200/20 shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
        <span className="font-display text-sm font-semibold text-[#fbf7ef]">
          Room Chat
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse chat"
          className="w-8 h-8 rounded-lg hover:bg-white/10 flex items-center justify-center text-slate-300 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div
        ref={listRef}
        className="flex-1 overflow-y-auto world-scroll p-3 space-y-2.5"
      >
        {messages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center px-4 text-xs text-slate-400">
            Say hello to everyone in your private world. Messages also float above your character.
          </div>
        ) : (
          messages.map((msg) => {
            const isSelf = msg.playerId === localPlayerId;
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-0.5 px-1">
                  <span className={isSelf ? 'text-amber-300 font-medium' : 'text-slate-300 font-medium'}>
                    {msg.playerName}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-code">{formatTime(msg.timestamp)}</span>
                </div>
                <div
                  className={`max-w-[85%] px-3 py-2 rounded-2xl text-xs leading-relaxed break-words ${
                    isSelf
                      ? 'bg-amber-400 text-[#19142c] rounded-br-sm font-medium'
                      : 'bg-white/10 text-[#fbf7ef] rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-white/10 bg-[#100e20] flex items-center gap-2"
      >
        <input
          type="text"
          value={draft}
          maxLength={MAX_CHAT_LENGTH}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Type a message..."
          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white/8 border border-white/10 text-xs text-[#fbf7ef] placeholder:text-slate-400 focus:outline-none focus:border-amber-300/60"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send message"
          className="w-9 h-9 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-40 text-[#19142c] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
