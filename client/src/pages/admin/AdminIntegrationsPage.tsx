import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Activity, CheckCircle2, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card } from '../../components/ui/Primitives';

export function AdminIntegrationsPage() {
  const [liveTest, setLiveTest] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [testingImage, setTestingImage] = useState(false);

  const { data, isFetching, refetch } = useQuery({
    queryKey: ['admin-integrations', liveTest],
    queryFn: async () =>
      (await api.get(`/admin/integration-status?test=${liveTest ? 'true' : 'false'}`)).data.data,
  });

  const runLivePing = async () => {
    setLiveTest(true);
    setTimeout(() => refetch(), 50);
  };

  const handleTestImage = async (file: File | undefined) => {
    if (!file) return;
    setTestingImage(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api.post('/admin/integration-status/test-image', fd);
      setTestResult(res.data.data);
    } finally {
      setTestingImage(false);
    }
  };

  const items = data
    ? [
        { name: 'Backend API', status: data.backendApi?.status, ms: data.backendApi?.latencyMs },
        { name: 'PostgreSQL Database', status: data.postgresql?.status, ms: data.postgresql?.latencyMs },
        { name: 'Prisma ORM', status: data.prismaOrm?.status, ms: data.prismaOrm?.latencyMs },
        { name: 'Cloudinary Storage', status: data.cloudinary?.status, ms: data.cloudinary?.latencyMs },
        {
          name: `Gemini AI (${data.geminiAi?.model})`,
          status: data.geminiAi?.status,
          ms: data.geminiAi?.latencyMs,
          extra: data.geminiAi?.errorCategory !== 'NONE' ? data.geminiAi?.errorCategory : null,
        },
        { name: 'Email Service (SMTP)', status: data.emailService?.status, ms: data.emailService?.latencyMs },
        { name: 'Nominatim Geocoder', status: data.geocoding?.status, ms: data.geocoding?.latencyMs },
        { name: 'OSRM Routing', status: data.routing?.status, ms: data.routing?.latencyMs },
        { name: 'JWT Authentication', status: data.authentication?.status },
        { name: 'Socket.IO Real-Time', status: data.socketIo?.status },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#22C55E]" />
            Integration Diagnostics &amp; Latency
          </h2>
          <p className="text-xs text-muted-foreground">
            Live connectivity status and response times without exposing credentials.
          </p>
        </div>
        <Button onClick={runLivePing} disabled={isFetching}>
          <RefreshCw className={`w-4 h-4 ${isFetching ? 'animate-spin' : ''}`} />
          Run Live Connection Test
        </Button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {items.map((item) => {
          const ok = item.status === 'connected' || item.status === 'configured';
          return (
            <Card key={item.name} className="p-4 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-xs">{item.name}</span>
                {ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[#22C55E] shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 text-amber-500 shrink-0" />
                )}
              </div>
              <p className="text-[11px] uppercase font-bold tracking-wider text-muted-foreground">
                {item.status?.replace(/_/g, ' ')}
              </p>
              {item.ms !== null && item.ms !== undefined && (
                <p className="text-[11px] text-muted-foreground">{item.ms} ms</p>
              )}
              {item.extra && <p className="text-[11px] text-amber-600">{item.extra}</p>}
            </Card>
          );
        })}
      </div>

      <Card className="p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <Sparkles className="w-4 h-4 text-[#22C55E]" />
            Test Gemini Plastic Image Classification
          </div>
          <label className="text-xs font-semibold px-3 py-2 rounded-xl border border-border cursor-pointer hover:bg-muted">
            {testingImage ? 'Analyzing...' : 'Upload Test Image'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => handleTestImage(e.target.files?.[0])}
            />
          </label>
        </div>
        {testResult && (
          <pre className="text-xs bg-muted p-3 rounded-xl overflow-x-auto">
            {JSON.stringify(testResult, null, 2)}
          </pre>
        )}
      </Card>
    </div>
  );
}
