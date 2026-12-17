import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NoWorkspace() {
  return (
    <main className="grid min-h-screen place-items-center p-4">
      <div className="card max-w-md p-8">
        <h1 className="headline text-4xl">
          No workspace yet<span className="text-accent">.</span>
        </h1>
        <p className="mt-3 text-muted">
          Your account isn&apos;t part of a studio workspace. Ask an admin to send you an invite link, then open it to join.
        </p>
        <Button asChild variant="secondary" className="mt-6">
          <Link href="/sign-in">Back to sign in</Link>
        </Button>
      </div>
    </main>
  );
}
