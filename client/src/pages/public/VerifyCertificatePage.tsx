import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Award, CheckCircle2, Download, Leaf } from 'lucide-react';
import { api } from '../../services/api';
import { Button, Card } from '../../components/ui/Primitives';

export function VerifyCertificatePage() {
  const { certificateNumber } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ['verify-cert', certificateNumber],
    queryFn: async () => {
      const res = await api.get(`/reports/certificates/verify/${certificateNumber}`);
      return res.data.data;
    },
    enabled: Boolean(certificateNumber),
  });

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/80 px-6 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-bold text-lg">
          <Leaf className="w-5 h-5 text-[#22C55E]" /> EcoTrace AI
        </Link>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-12">
        {isLoading && <p className="text-center text-sm">Verifying certificate...</p>}
        {error && (
          <Card className="p-6 text-center text-red-600 text-sm">
            Certificate could not be verified.
          </Card>
        )}
        {data && (
          <Card className="p-8 space-y-6 border-2 border-[#22C55E]/40">
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-full bg-[#22C55E]/15 text-[#22C55E]">
                <Award className="w-7 h-7" />
              </div>
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#22C55E]">
                  <CheckCircle2 className="w-4 h-4" /> VERIFIED RECYCLING CERTIFICATE
                </div>
                <h1 className="text-2xl font-bold">{data.certificateNumber}</h1>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm border-y border-border py-4">
              <div>
                <p className="text-xs text-muted-foreground">Contributor</p>
                <p className="font-semibold">{data.contributor?.fullName}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Verified Recycled Weight</p>
                <p className="font-semibold">{data.recycledWeightKg} kg ({data.plasticCategory})</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Recycling Center</p>
                <p className="font-semibold">
                  {data.recyclingCenter?.centerName} ({data.recyclingCenter?.city})
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Issued Date</p>
                <p className="font-semibold">{new Date(data.issuedAt).toLocaleDateString()}</p>
              </div>
            </div>

            <a
              href={`${import.meta.env.VITE_API_URL || '/api/v1'}/reports/certificates/${data.certificateNumber}/pdf`}
              target="_blank"
              rel="noreferrer"
            >
              <Button className="w-full">
                <Download className="w-4 h-4" /> Download Official PDF Certificate
              </Button>
            </a>
          </Card>
        )}
      </main>
    </div>
  );
}
