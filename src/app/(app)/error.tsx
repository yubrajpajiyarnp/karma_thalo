"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const forbidden = error.message?.startsWith("Forbidden");
  return (
    <div className="card mx-auto mt-10 max-w-lg p-8">
      <h1 className="headline text-4xl">
        {forbidden ? "Not for your role" : "Something broke"}
        <span className="text-accent">.</span>
      </h1>
      <p className="mt-3 text-muted">
        {forbidden ? "Your role can't open this page. Ask an admin if you need access." : "We couldn't load this page. Try again, or head back home."}
      </p>
      <div className="mt-6 flex gap-2">
        {!forbidden && <Button onClick={reset}>Try again</Button>}
        <Button asChild variant="secondary">
          <Link href="/">Home</Link>
        </Button>
      </div>
    </div>
  );
}
