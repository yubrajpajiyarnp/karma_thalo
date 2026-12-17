import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Construction } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, PageTitle } from "@/components/ui/primitives";
import { navFor } from "@/lib/nav";

// Placeholder for modules that arrive in later phases (listed in PLAN.md "Mocked / stubbed").
export async function generateMetadata({ params }: PageProps<"/[...slug]">): Promise<Metadata> {
  const { slug } = await params;
  return { title: navFor("/" + slug.join("/"))?.label ?? "Not found" };
}

export default async function ComingSoon({ params }: PageProps<"/[...slug]">) {
  const { slug } = await params;
  const item = navFor("/" + slug.join("/"));
  if (!item) notFound();
  return (
    <div className="flex flex-col gap-6">
      <PageTitle eyebrow={`Coming in phase ${item.phase}`}>{item.label}</PageTitle>
      <Card className="flex max-w-2xl flex-col items-start gap-4 bg-tint">
        <Construction className="size-10 text-accent" aria-hidden />
        <p className="text-lg">{item.blurb}</p>
        <p className="text-sm text-muted">
          This module is on the build plan for phase {item.phase}. The data model and permissions for it are already in place.
        </p>
        <Button asChild variant="secondary">
          <Link href="/">Back to Home</Link>
        </Button>
      </Card>
    </div>
  );
}
