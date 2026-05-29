import { useState, useMemo } from "react";
import { useRoute, Link } from "wouter";
import { 
  useGetJob, 
  getGetJobQueryKey, 
  useGetJobStix 
} from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, ChevronLeft, Loader2, AlertTriangle, ShieldCheck, Database } from "lucide-react";
import { format } from "date-fns";

export default function JobDetail() {
  const [, params] = useRoute("/jobs/:id");
  const id = params?.id ? parseInt(params.id, 10) : 0;
  
  const [filterType, setFilterType] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const { data: job, isLoading, error } = useGetJob(id, {
    query: {
      enabled: !!id,
      queryKey: getGetJobQueryKey(id)
    }
  });

  const { refetch: fetchStix, isFetching: isDownloading } = useGetJobStix(id, {
    query: {
      enabled: false, // Only fetch on click
      queryKey: ["jobStix", id]
    }
  });

  const handleDownloadStix = async () => {
    try {
      const { data: stixData } = await fetchStix();
      if (!stixData) return;
      
      const blob = new Blob([JSON.stringify(stixData, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stix-bundle-${id}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to download STIX bundle", err);
    }
  };

  const getIocTypeColor = (type: string) => {
    const categories = {
      network: ['ipv4', 'ipv6', 'domain', 'url'],
      hash: ['md5', 'sha1', 'sha256', 'sha512'],
      email: ['email'],
      cve: ['cve']
    };

    if (categories.network.includes(type)) return "bg-blue-500/10 text-blue-400 border-blue-500/20";
    if (categories.hash.includes(type)) return "bg-purple-500/10 text-purple-400 border-purple-500/20";
    if (categories.email.includes(type)) return "bg-teal-500/10 text-teal-400 border-teal-500/20";
    if (categories.cve.includes(type)) return "bg-orange-500/10 text-orange-400 border-orange-500/20";
    return "bg-gray-500/10 text-gray-400 border-gray-500/20";
  };

  const getTlpColor = (tlp?: string | null) => {
    if (!tlp) return "bg-gray-800 text-gray-400 border-gray-700";
    switch (tlp) {
      case 'TLP:GREEN': return "bg-green-500/10 text-green-400 border-green-500/30";
      case 'TLP:AMBER': return "bg-amber-500/10 text-amber-400 border-amber-500/30";
      case 'TLP:RED': return "bg-red-500/10 text-red-400 border-red-500/30";
      case 'TLP:WHITE':
      default: return "bg-gray-500/10 text-gray-400 border-gray-500/30";
    }
  };

  const filteredIocs = useMemo(() => {
    if (!job?.iocs) return [];
    let result = job.iocs;
    if (filterType !== "all") {
      result = result.filter(ioc => ioc.type === filterType);
    }
    if (searchQuery) {
      const lowerQ = searchQuery.toLowerCase();
      result = result.filter(ioc => 
        ioc.value.toLowerCase().includes(lowerQ) || 
        (ioc.context && ioc.context.toLowerCase().includes(lowerQ))
      );
    }
    return result;
  }, [job?.iocs, filterType, searchQuery]);

  const uniqueTypes = useMemo(() => {
    if (!job?.iocs) return [];
    return Array.from(new Set(job.iocs.map(i => i.type))).sort();
  }, [job?.iocs]);

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !job) {
    return (
      <div className="flex flex-col items-center justify-center h-full space-y-4">
        <AlertTriangle className="h-12 w-12 text-destructive" />
        <h2 className="text-xl font-bold">Job Not Found</h2>
        <Button asChild variant="outline">
          <Link href="/">Return Home</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex items-center space-x-4 mb-4">
        <Button asChild variant="ghost" size="icon" className="h-8 w-8">
          <Link href="/">
            <ChevronLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="flex-1">
          <div className="flex items-center space-x-3">
            <h1 className="text-2xl font-bold tracking-tight">Job Analysis</h1>
            {job.status === "complete" ? (
              <Badge variant="outline" className="bg-green-500/10 text-green-400 border-green-500/30">COMPLETED</Badge>
            ) : job.status === "error" ? (
              <Badge variant="outline" className="bg-red-500/10 text-red-400 border-red-500/30">FAILED</Badge>
            ) : (
              <Badge variant="outline" className="bg-amber-500/10 text-amber-400 border-amber-500/30 animate-pulse">PROCESSING</Badge>
            )}
          </div>
          <p className="text-muted-foreground font-mono text-sm mt-1">{job.filename}</p>
        </div>
        
        {job.status === "complete" && (
          <Button onClick={handleDownloadStix} disabled={isDownloading} className="font-mono text-xs">
            {isDownloading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
            EXPORT STIX 2.1
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center">
              <Database className="w-4 h-4 mr-2" /> TOTAL EXTRACTED
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold font-mono">{job.iocCount ?? 0}</div>
          </CardContent>
        </Card>
        
        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground flex items-center">
              <ShieldCheck className="w-4 h-4 mr-2" /> JOB ID
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold font-mono">#{job.id}</div>
          </CardContent>
        </Card>

        <Card className="bg-card/50 border-border">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">TIMESTAMP</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold font-mono">{format(new Date(job.createdAt), "yyyy-MM-dd HH:mm")}</div>
            <div className="text-xs text-muted-foreground mt-1 uppercase">UTC / ISO 8601</div>
          </CardContent>
        </Card>
      </div>

      {job.errorMessage && (
        <Card className="border-red-500/30 bg-red-500/5">
          <CardHeader>
            <CardTitle className="text-red-500 text-sm flex items-center">
              <AlertTriangle className="w-4 h-4 mr-2" />
              EXTRACTION ERROR
            </CardTitle>
            <CardDescription className="text-red-400/80 font-mono text-xs">
              {job.errorMessage}
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {job.status === "complete" && (
        <Card className="border-border">
          <CardHeader className="border-b border-border bg-card/30 pb-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <CardTitle className="text-lg">Extracted Indicators</CardTitle>
              <div className="flex items-center space-x-2 w-full md:w-auto">
                <Input 
                  placeholder="Search value or context..." 
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full md:w-64 font-mono text-sm bg-background"
                />
                <Select value={filterType} onValueChange={setFilterType}>
                  <SelectTrigger className="w-[140px] font-mono text-sm bg-background">
                    <SelectValue placeholder="All Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">ALL TYPES</SelectItem>
                    {uniqueTypes.map(t => (
                      <SelectItem key={t} value={t} className="uppercase">{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-card/50">
                  <TableRow>
                    <TableHead className="w-[100px]">Type</TableHead>
                    <TableHead>Value</TableHead>
                    <TableHead className="w-[100px]">TLP</TableHead>
                    <TableHead className="w-[150px]">Confidence</TableHead>
                    <TableHead className="hidden md:table-cell">Context</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredIocs.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="h-32 text-center text-muted-foreground font-mono text-sm">
                        NO_IOCS_FOUND
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredIocs.map((ioc) => (
                      <TableRow key={ioc.id} className="border-border">
                        <TableCell>
                          <Badge variant="outline" className={`uppercase text-[10px] font-mono ${getIocTypeColor(ioc.type)}`}>
                            {ioc.type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-sm break-all">
                          {ioc.value}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={`uppercase text-[10px] font-mono ${getTlpColor(ioc.tlp)}`}>
                            {ioc.tlp || 'NONE'}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {ioc.confidence !== null && ioc.confidence !== undefined ? (
                            <div className="flex items-center space-x-2">
                              <Progress value={ioc.confidence} className="h-1.5 w-16" />
                              <span className="text-xs font-mono text-muted-foreground">{ioc.confidence}%</span>
                            </div>
                          ) : <span className="text-xs text-muted-foreground">-</span>}
                        </TableCell>
                        <TableCell className="hidden md:table-cell text-sm text-muted-foreground truncate max-w-[200px]" title={ioc.context || ""}>
                          {ioc.context || "-"}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
