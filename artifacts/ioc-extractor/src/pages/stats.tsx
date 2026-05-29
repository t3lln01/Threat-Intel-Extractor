import { useGetJobStats } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Activity, Database, CheckCircle, XCircle } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

export default function Stats() {
  const { data: stats, isLoading } = useGetJobStats();

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!stats) return null;

  const iocTypeData = Object.entries(stats.byIocType)
    .map(([name, value]) => ({ name: name.toUpperCase(), value }))
    .sort((a, b) => b.value - a.value);

  const getTypeColor = (index: number) => {
    const colors = ['#3b82f6', '#8b5cf6', '#14b8a6', '#f97316', '#64748b'];
    return colors[index % colors.length];
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight mb-2">Global Intelligence</h1>
        <p className="text-muted-foreground">Aggregated statistics across all extraction jobs.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center">
              <Activity className="w-4 h-4 mr-2 text-primary" /> TOTAL JOBS
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold font-mono">{stats.totalJobs}</div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center">
              <Database className="w-4 h-4 mr-2 text-primary" /> TOTAL IOCS
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold font-mono text-primary">{stats.totalIocs}</div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center">
              <CheckCircle className="w-4 h-4 mr-2 text-green-500" /> SUCCESSFUL
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold font-mono text-green-500">
              {stats.byStatus['complete'] || 0}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center">
              <XCircle className="w-4 h-4 mr-2 text-red-500" /> FAILED
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-4xl font-bold font-mono text-red-500">
              {stats.byStatus['error'] || 0}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card className="border-border">
          <CardHeader>
            <CardTitle>IOC Distribution by Type</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={iocTypeData} layout="vertical" margin={{ top: 5, right: 30, left: 40, bottom: 5 }}>
                  <XAxis type="number" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis dataKey="name" type="category" stroke="#888888" fontSize={12} tickLine={false} axisLine={false} width={100} />
                  <Tooltip 
                    cursor={{fill: 'rgba(255, 255, 255, 0.05)'}}
                    contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', borderRadius: '4px', fontFamily: 'monospace' }}
                  />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                    {iocTypeData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={getTypeColor(index)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border bg-card/30">
          <CardHeader>
            <CardTitle>Status Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
             <div className="space-y-6">
              {['complete', 'processing', 'pending', 'error'].map((status) => {
                const count = stats.byStatus[status] || 0;
                const percentage = stats.totalJobs > 0 ? (count / stats.totalJobs) * 100 : 0;
                
                let colorClass = "bg-primary";
                if (status === 'complete') colorClass = "bg-green-500";
                if (status === 'error') colorClass = "bg-red-500";
                if (status === 'processing') colorClass = "bg-amber-500";

                return (
                  <div key={status} className="space-y-2">
                    <div className="flex items-center justify-between text-sm">
                      <span className="uppercase font-mono tracking-wider">{status}</span>
                      <span className="text-muted-foreground font-mono">{count} ({percentage.toFixed(1)}%)</span>
                    </div>
                    <div className="w-full bg-secondary rounded-full h-2">
                      <div className={`${colorClass} h-2 rounded-full`} style={{ width: `${percentage}%` }} />
                    </div>
                  </div>
                );
              })}
             </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
