import { useEffect, useRef, useState } from 'react';
import { Bot, Mic, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { api } from '../../services/api';
import { AppLanguage, useLanguage } from '../../context/LanguageContext';
import { Button, Card } from '../ui/Primitives';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  failedQuery?: string;
}

export function ChatbotWidget() {
  const { lang, setLang, t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', text: t('chat.welcome') },
  ]);

  const endRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recRef = useRef<any>(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].role === 'assistant') {
        return [{ role: 'assistant', text: t('chat.welcome') }];
      }
      return prev;
    });
  }, [lang]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      try {
        recRef.current?.stop?.();
      } catch {
        // ignore cleanup error
      }
    };
  }, []);

  const startVoiceInput = () => {
    setVoiceError('');
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceError(t('chat.voiceUnsupported'));
      return;
    }
    try {
      const rec = new SpeechRec();
      recRef.current = rec;
      rec.lang = lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
      rec.interimResults = false;
      setListening(true);
      rec.onresult = (e: any) => {
        const transcript = e.results?.[0]?.[0]?.transcript;
        if (transcript) setInput(transcript);
        setListening(false);
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceError(t('chat.voiceDenied'));
      };
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
      setVoiceError(t('chat.voiceDenied'));
    }
  };

  const submitQuery = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed || loading) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setMessages((prev) => [...prev, { role: 'user', text: trimmed }]);
    setLoading(true);
    setVoiceError('');

    try {
      const res = await api.post(
        '/classification/assistant',
        { message: trimmed, language: lang },
        { signal: controller.signal, timeout: 18000 }
      );
      const reply = res.data?.data?.reply || t('chat.sendFailed');
      setMessages((prev) => [...prev, { role: 'assistant', text: reply }]);
    } catch (err: any) {
      if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') return;
      const msg = err?.response?.data?.message || t('chat.sendFailed');
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: msg, failedQuery: trimmed },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;
    const text = input.trim();
    setInput('');
    await submitQuery(text);
  };

  const clearChat = () => {
    abortRef.current?.abort();
    setLoading(false);
    setVoiceError('');
    setMessages([{ role: 'assistant', text: t('chat.welcome') }]);
  };

  return (
    <div className="fixed bottom-5 right-5 z-40">
      {!open ? (
        <Button
          onClick={() => setOpen(true)}
          className="rounded-full h-12 px-4 shadow-lg"
          aria-label="Open EcoTrace AI Assistant"
        >
          <Bot className="w-5 h-5" />
          <span className="hidden sm:inline">EcoTrace AI</span>
        </Button>
      ) : (
        <Card className="w-80 sm:w-96 shadow-2xl overflow-hidden flex flex-col max-h-[540px]">
          <div className="bg-[#142D23] text-[#F6F8F4] px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Bot className="w-5 h-5 text-[#22C55E] shrink-0" />
              <span className="font-semibold text-sm truncate">{t('chat.title')}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as AppLanguage)}
                className="bg-[#234234] text-xs rounded px-2 py-1 text-white border border-white/10"
                aria-label="Assistant language"
              >
                <option value="en">EN</option>
                <option value="te">తెలుగు</option>
                <option value="hi">हिंदी</option>
              </select>
              <button
                type="button"
                onClick={clearChat}
                className="p-1 rounded hover:bg-white/10"
                title={t('chat.clear')}
                aria-label={t('chat.clear')}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1 rounded hover:bg-white/10"
                aria-label="Close assistant"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 text-sm bg-background">
            {messages.map((m, idx) => (
              <div key={idx} className="space-y-1">
                <div
                  className={`p-2.5 rounded-xl max-w-[88%] whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'ml-auto bg-[#22C55E] text-white dark:bg-[#A3E635] dark:text-[#101814]'
                      : 'bg-muted text-foreground'
                  }`}
                >
                  {m.text}
                </div>
                {m.failedQuery && (
                  <button
                    type="button"
                    onClick={() => submitQuery(m.failedQuery!)}
                    className="inline-flex items-center gap-1 text-xs text-[#22C55E] hover:underline"
                  >
                    <RefreshCw className="w-3 h-3" /> {t('chat.retry')}
                  </button>
                )}
              </div>
            ))}
            {loading && <div className="text-xs text-muted-foreground">{t('chat.thinking')}</div>}
            <div ref={endRef} />
          </div>

          <div className="px-3 pt-2 pb-1 flex flex-wrap gap-1.5 border-t border-border bg-card">
            {[t('chat.q1'), t('chat.q2'), t('chat.q3')].map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => submitQuery(q)}
                className="text-[11px] px-2 py-1 rounded-lg bg-muted hover:bg-muted/80 text-foreground transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          {voiceError && (
            <div className="px-3 py-1 text-[11px] text-amber-600 dark:text-amber-400 bg-card">
              {voiceError}
            </div>
          )}

          <form onSubmit={sendMessage} className="p-2.5 border-t border-border flex items-end gap-1.5 bg-card">
            <textarea
              rows={1}
              placeholder={t('chat.placeholder')}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage(e);
                }
              }}
              className="flex-1 min-h-[38px] max-h-24 resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#22C55E]"
            />
            <Button
              type="button"
              size="sm"
              variant={listening ? 'destructive' : 'outline'}
              onClick={startVoiceInput}
              title="Voice Input"
              aria-label="Voice input"
            >
              <Mic className="w-4 h-4" />
            </Button>
            <Button type="submit" size="sm" disabled={loading || !input.trim()} aria-label="Send message">
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
