import { useState } from 'react';
import { Bot, Mic, Send, X } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card, Input } from '../ui/Primitives';

interface Message {
  role: 'user' | 'assistant';
  text: string;
}

export function ChatbotWidget() {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<'en' | 'te' | 'hi'>('en');
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);

  const startVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;
    const rec = new SpeechRec();
    rec.lang = lang === 'te' ? 'te-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e: any) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) setInput(transcript);
      setListening(false);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: 'Hi! I am EcoTrace AI Assistant. Ask me about plastic resin codes (1-7), segregation, rewards, or tracking your batches.',
    },
  ]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || loading) return;

    const userText = input.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: userText }]);
    setLoading(true);

    try {
      const res = await api.post('/classification/assistant', {
        message: userText,
        language: lang,
      });
      setMessages((prev) => [...prev, { role: 'assistant', text: res.data.data.reply }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: 'Please sign in to access personalized batch tracking, or ask about plastic resin codes 1-7.',
        },
      ]);
    } finally {
      setLoading(false);
    }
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
        <Card className="w-80 sm:w-96 shadow-2xl overflow-hidden flex flex-col max-h-[500px]">
          <div className="bg-[#172D23] text-[#F5F7F2] px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bot className="w-5 h-5 text-[#22C55E]" />
              <span className="font-semibold text-sm">EcoTrace AI Assistant</span>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value as 'en' | 'te' | 'hi')}
                className="bg-[#234234] text-xs rounded px-2 py-1 text-white border border-white/10"
                aria-label="Assistant language"
              >
                <option value="en">EN</option>
                <option value="te">తెలుగు</option>
                <option value="hi">हिंदी</option>
              </select>
              <button onClick={() => setOpen(false)} className="hover:opacity-75">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 text-sm bg-background">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-2.5 rounded-xl max-w-[85%] whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-auto bg-[#22C55E] text-white dark:bg-[#A3E635] dark:text-[#101814]'
                    : 'bg-muted text-foreground'
                }`}
              >
                {m.text}
              </div>
            ))}
            {loading && <div className="text-xs text-muted-foreground">Thinking...</div>}
          </div>

          <form onSubmit={sendMessage} className="p-2.5 border-t border-border flex gap-1.5">
            <Input
              placeholder="Ask about PET, rewards, tracking..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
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
            <Button type="submit" size="sm" disabled={loading}>
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
