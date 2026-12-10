import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card } from '../../components/ui/Primitives';

export function AdminIntegrationsPage() {
  const [liveTest, setLiveTest] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-integrations', liveTest],
    queryFn: async () =>
      (await api.get(`/admin/integration-status?test=${liveTest ? 'true' : 'false'}`)).data.data,
  });

  const runLivePing = async () => {
    setLiveTest(true);
    setTimeout(() => refetch(), 50);
  };

  const items = data
    ? [
        { name: 'Backend API', status: data.backendApi?.status },
        { name: 'PostgreSQL Database', status: data.postgresql?.status },
        { name: 'Prisma ORM', status: data.prismaOrm?.status },
        { name: 'Cloudinary Storage', status: data.cloudinary?.status },
        { name: `Gemini AI (${data.geminiAi?.model})`, status: data.geminiAi?.status },
        { name: 'JWT Authentication', status: data.authentication?.status },
        { name: 'Email Service (SMTP)', status: data.emailService?.status },
        { name: 'Socket.IO Real-Time', status: data.socketIo?.status },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#22C55E]" />
            Integration Health Monitoring
          </h2>
          <p className="text-xs text-muted-foreground">
            Live connectivity status without exposing API keys or database credentials.
          </p>
        </div>
        <Button onClick={runLivePing} disabled={isFetching}>
          <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
          Run Live Connection Test
        </Button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {items.map((item) => {
          const ok = item.status === 'connected' || item.status === 'configured';
          return (
            <Card key={item.name} className="p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{item.name}</span>
                {ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                ) : (
                  <XCircle className="w-4 h-4 text-amber-500" />
                )}
              </div>
              <p className="text-xs uppercase font-bold tracking-wider text-muted-foreground">
                {item.status?.replace(/_/g, ' ')}
              </p>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
