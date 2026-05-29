import { useState, useRef, useCallback } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { 
  useListJobs, 
  getListJobsQueryKey, 
  useDeleteJob 
} from "@workspace/api-client-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Upload, FileText, Trash2, ChevronRight, Loader2, AlertCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

export default function Home() {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [_, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const { data: jobs = [], isLoading } = useListJobs({
    query: {
      queryKey: getListJobsQueryKey(),
      refetchInterval: 3000,
    }
  });

  const deleteJob = useDeleteJob();

  const handleUpload = async (file: File) => {
    setIsUploading(true);
    setUploadProgress(0);
    const formData = new FormData();
    formData.append("file", file);

    try {
      // Simulate progress since fetch doesn't support upload progress natively
      const progressInterval = setInterval(() => {
        setUploadProgress(p => Math.min(p + 10, 90));
      }, 200);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      clearInterval(progressInterval);
      setUploadProgress(100);

      if (!res.ok) {
        throw new Error("Upload failed");
      }

      const data = await res.json();
      await queryClient.invalidateQueries({ queryKey: getListJobsQueryKey() });
      if (data.id) {
        setLocation(`/jobs/${data.id}`);
      }
    } catch (error) {
      console.error(error);
      // Handle error visually if needed
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const onDragLeave = () => {
    setIsDragging(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleUpload(e.dataTransfer.files[0]);
    }
  };

  const onFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      handleUpload(e.target.files[0]);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
      case "processing":
        return <Badge variant="outline" className="bg-amber-500/10 text-amber-500 border-amber-500/20">Processing</Badge>;
      case "complete":
        return <Badge variant="outline" className="bg-green-500/10 text-green-500 border-green-500/20">Complete</Badge>;
      case "error":
        return <Badge variant="outline" className="bg-red-500/10 text-red-500 border-red-500/20">Error</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteJob.mutateAsync({ id });
      queryClient.invalidateQueries({ queryKey: getListJobsQueryKey() });
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight mb-2">Ingestion</h1>
        <p className="text-muted-foreground">Upload reports, emails, or logs to extract Indicators of Compromise.</p>
      </div>

      <Card className="border-dashed border-2 bg-card/50">
        <CardContent className="p-0">
          <div
            className={`flex flex-col items-center justify-center p-12 transition-colors ${
              isDragging ? "bg-primary/5 border-primary" : ""
            }`}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
          >
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              onChange={onFileChange}
              accept=".pdf,.doc,.docx,.csv,.xlsx,.txt"
            />
            
            {isUploading ? (
              <div className="flex flex-col items-center space-y-4 w-full max-w-xs">
                <Loader2 className="h-10 w-10 text-primary animate-spin" />
                <div className="w-full bg-secondary rounded-full h-2">
                  <div 
                    className="bg-primary h-2 rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
                <p className="text-sm font-mono text-muted-foreground">PROCESSING_FILE...</p>
              </div>
            ) : (
              <>
                <div className="h-16 w-16 bg-secondary/50 rounded-full flex items-center justify-center mb-4">
                  <Upload className="h-8 w-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-semibold mb-1">Drag and drop file</h3>
                <p className="text-sm text-muted-foreground mb-6 text-center max-w-sm">
                  Accepts PDF, DOCX, CSV, XLSX, and TXT formats. Max file size 50MB.
                </p>
                <Button onClick={() => fileInputRef.current?.click()} variant="secondary">
                  Browse Files
                </Button>
              </>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="space-y-4">
        <h2 className="text-xl font-bold tracking-tight">Recent Jobs</h2>
        <Card>
          <Table>
            <TableHeader>
              <TableRow className="border-border">
                <TableHead className="w-[300px]">Filename</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Extracted IOCs</TableHead>
                <TableHead>Time</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-24 text-center">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : jobs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="h-32 text-center text-muted-foreground">
                    No ingestion jobs found.
                  </TableCell>
                </TableRow>
              ) : (
                jobs.map((job) => (
                  <TableRow key={job.id} className="border-border group">
                    <TableCell className="font-medium">
                      <div className="flex items-center space-x-2">
                        <FileText className="h-4 w-4 text-muted-foreground" />
                        <span className="truncate max-w-[250px]" title={job.filename}>
                          {job.filename}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{getStatusBadge(job.status)}</TableCell>
                    <TableCell>
                      <span className="font-mono text-sm">{job.iocCount ?? "-"}</span>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-sm">
                      {formatDistanceToNow(new Date(job.createdAt), { addSuffix: true })}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end space-x-2">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleDelete(job.id);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="sm" asChild className="h-8 font-mono text-xs">
                          <Link href={`/jobs/${job.id}`}>
                            VIEW <ChevronRight className="ml-1 h-3 w-3" />
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  );
}
