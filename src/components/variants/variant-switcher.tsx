"use client";

import Link from "next/link";
import { useOptionalVariantWorkspace } from "@/components/bmc/variant-workspace";
import {
  sortVariants,
  switchBlockReason,
  variantBadges,
  variantHref,
  type VariantSummary,
} from "@/lib/variants/presentation";

type VariantSwitcherProps = {
  projectId: string;
  variants: VariantSummary[];
  currentId: string;
};

const cardBase = "flex h-full flex-col gap-1 rounded-xl border-2 px-3 py-2 text-sm";
const badgeClass =
  "rounded border border-border px-1.5 py-0.5 text-xs font-bold text-muted";

/**
 * Pasek wariantów nad płótnem: jeden rząd zwartych kart, przewijany poziomo. Zmiana wariantu przemontowuje płótno, więc przy
 * niezapisanych zmianach (dirty z VariantWorkspaceProvider) przełączenie jest zablokowane. VIEWER nie ma edytora, więc dostaje
 * zwykłe linki. Link zachowuje otwarty pasek (`?pasek=1`) i przewija okno na górę, żeby od razu widać było pasek i całe płótno.
 * Wszystkie teksty (także nazwy wariantów, które pisze użytkownik i model) to węzły tekstowe React.
 */
export function VariantSwitcher({ projectId, variants, currentId }: VariantSwitcherProps) {
  const workspace = useOptionalVariantWorkspace();
  const blockReason = switchBlockReason(workspace?.dirty ?? false);

  return (
    <nav aria-label="Warianty modelu" className="flex flex-col gap-2">
      {blockReason ? (
        <p role="status" className="text-sm text-medium-fg">
          {blockReason}
        </p>
      ) : null}
      <ul className="flex flex-nowrap gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]">
        {sortVariants(variants).map((variant) => {
          const current = variant.id === currentId;
          const badges = variantBadges(variant);
          const content = (
            <>
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="min-w-0 font-bold break-words">{variant.name}</span>
                {badges.map((badge) => (
                  <span key={badge} className={badgeClass}>
                    {badge}
                  </span>
                ))}
                {current ? <span className={badgeClass}>Otwarty</span> : null}
              </span>
              <span className="text-xs text-muted">
                Wersja {variant.version}
                {variant.entryCount !== null ? ` · wpisów: ${variant.entryCount}` : ""}
              </span>
            </>
          );

          return (
            <li key={variant.id} className="w-56 shrink-0 sm:w-60">
              {current ? (
                <div aria-current="true" className={`${cardBase} border-ring bg-tint`}>
                  {content}
                </div>
              ) : blockReason ? (
                <div aria-disabled="true" className={`${cardBase} border-dashed border-border opacity-60`}>
                  {content}
                </div>
              ) : (
                <Link
                  href={variantHref(projectId, variant, { strip: true })}
                  onClick={() => window.scrollTo({ top: 0 })}
                  className={`${cardBase} border-border hover:bg-tint`}
                >
                  {content}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
