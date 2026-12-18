import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-8">
      <h1 className="headline text-4xl">
        Not for your role<span className="text-accent">.</span>
      </h1>
      <p className="mt-3 text-muted">Your role can&apos;t open that page. Ask an admin if you need access.</p>
      <Button asChild variant="secondary" className="mt-6">
        <Link href="/">Home</Link>
      </Button>
    </div>
  );
}
