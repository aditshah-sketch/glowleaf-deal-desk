"use client";
import Link from "next/link";
import { ChevronLeft, FlaskConical, Mail, SearchX } from "lucide-react";
import { ButtonLink, Card, EmptyState, ErrorState, useFetch } from "./ui";
import { CampaignSkeleton, CampaignView } from "./campaign";
import type { BatchData } from "./types";

export default function CampaignDetail({ id }: { id: string }) {
  const { data, error, loading, reload } = useFetch<BatchData & { errors?: { code: string }[] }>(`/api/batches/${id}?include=messages,decisions`, 5_000);
  const notFound = data && !data.ok;
  return (
    <div className="space-y-4">
      <Link href="/campaigns" className="inline-flex items-center gap-1 text-[13px] font-medium text-muted hover:text-ink">
        <ChevronLeft className="h-4 w-4" /> Campaigns
      </Link>
      {error && <ErrorState message={error} onRetry={reload} />}
      {loading && <CampaignSkeleton />}
      {notFound && (
        <Card>
          <EmptyState icon={<SearchX className="h-5 w-5" />} title="Campaign not found" body="This link may be from another workspace or the campaign was removed." action={<ButtonLink href="/campaigns">Back to campaigns</ButtonLink>} />
        </Card>
      )}
      {data?.ok && (
        <CampaignView
          data={data}
          headerActions={
            <>
              <ButtonLink href={`/simulate?batch=${id}`} size="sm" variant="onDark">
                <FlaskConical className="h-3.5 w-3.5" /> Simulate replies
              </ButtonLink>
              <ButtonLink href={`/outbox?batch=${id}`} size="sm" variant="onDark">
                <Mail className="h-3.5 w-3.5" /> Emails
              </ButtonLink>
            </>
          }
        />
      )}
    </div>
  );
}
