import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-3xl font-semibold">Page not found</h1>
        <p className="mt-2 text-muted-foreground">The link may be wrong, or the page was removed.</p>
        <Button asChild className="mt-6"><Link href="/">Go to the start page</Link></Button>
      </div>
    </main>
  );
}
